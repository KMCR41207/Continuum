import { it, expect } from "vitest";
import { mkdtemp, writeFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { projectSync } from "../../server/projectSync";
import type { CliContext } from "../../server/cli";
it("offline checkpoints retain their idempotency key and are isolated by credential and destination", async () => {
  const root = await mkdtemp(join(tmpdir(), "continuum-sync-"));
  const p = "11111111-1111-4111-8111-111111111111";
  try {
    await writeFile(join(root, "CONTINUUM.md"), `project: ${p}`);
    await writeFile(
      join(root, "report.json"),
      JSON.stringify({ summary: "Implemented fixture", pending: ["Review"] }),
    );
    let online = false;
    let acknowledged = false;
    const received: any[] = [];
    const ctx = {
      cwd: root,
      home: root,
      env: {
        CONTINUUM_TOKEN: "ctm_" + "a".repeat(64),
        CONTINUUM_API_URL: "http://127.0.0.1:3101",
      },
      call: async (op: string, args: any) => {
        if (op === "start_session")
          return { persisted: true, status: "active" };
        received.push(args);
        if (!online) throw Error("offline");
        return acknowledged
          ? { persisted: true, id: p, revision: 1 }
          : { persisted: true, revision: 1 };
      },
    } as unknown as CliContext;
    await expect(projectSync(["publish", "report.json"], ctx)).rejects.toThrow(
      "offline",
    );
    online = true;
    ctx.env = { ...ctx.env, CONTINUUM_TOKEN: "ctm_" + "b".repeat(64) };
    expect(
      ((await projectSync(["flush"], ctx)) as any).acknowledgements,
    ).toHaveLength(0);
    ctx.env = { ...ctx.env, CONTINUUM_TOKEN: "ctm_" + "a".repeat(64) };
    ctx.env = { ...ctx.env, CONTINUUM_API_URL: "http://127.0.0.1:3102" };
    expect(
      ((await projectSync(["flush"], ctx)) as any).acknowledgements,
    ).toHaveLength(0);
    ctx.env = { ...ctx.env, CONTINUUM_API_URL: "http://127.0.0.1:3101" };
    await expect(projectSync(["flush"], ctx)).rejects.toThrow(
      /acknowledgement/,
    );
    acknowledged = true;
    expect(
      ((await projectSync(["flush"], ctx)) as any).acknowledgements,
    ).toHaveLength(1);
    expect(received[1].idempotency_key).toBe(received[0].idempotency_key);
    expect(received[2].idempotency_key).toBe(received[0].idempotency_key);
    expect(await readdir(join(root, ".continuum", "sync"))).toHaveLength(3);
  } finally {
    expect(root.startsWith(join(tmpdir(), "continuum-sync-"))).toBe(true);
    await rm(root, { recursive: true, force: true });
  }
});

it("lifecycle reads recover one offline checkpoint without changing its retry key", async () => {
  const root = await mkdtemp(join(tmpdir(), "continuum-hook-recovery-"));
  try {
    const project = "11111111-1111-4111-8111-111111111111";
    await writeFile(join(root, "CONTINUUM.md"), `project: ${project}`);
    await writeFile(join(root, "report.json"), JSON.stringify({summary:"Offline authored work"}));
    let online = false;
    const attempts: any[] = [];
    const ctx = {cwd:root, home:root, env:{CONTINUUM_TOKEN:"ctm_"+"a".repeat(64), CONTINUUM_API_URL:"http://127.0.0.1:3101"}, call:async(op:string,args:any)=>{
      if(op === "publish_progress") {
        attempts.push(args);
        if(!online) throw Error("offline");
        return {persisted:true,id:project,revision:1};
      }
      if(op === "get_project_updates") return {updates:[],next_revision:1};
      return {persisted:true,status:"active"};
    }} as unknown as CliContext;
    await expect(projectSync(["publish","report.json"],ctx)).rejects.toThrow("offline");
    online=true;
    ctx.env.CONTINUUM_SYNC_HOOK_ACTIVE="1";
    expect((await projectSync(["pull"],ctx) as any).pending_local).toBe(0);
    expect(attempts).toHaveLength(2);
    expect(attempts[1]).toEqual(attempts[0]);
    await projectSync(["pull"],ctx);
    expect(attempts).toHaveLength(2);
  } finally {
    expect(root.startsWith(join(tmpdir(),"continuum-hook-recovery-"))).toBe(true);
    await rm(root,{recursive:true,force:true});
  }
});
