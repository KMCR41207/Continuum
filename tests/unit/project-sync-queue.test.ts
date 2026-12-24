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

it("startup retrieves context while draining a backlog one checkpoint per hook", async () => {
  const root = await mkdtemp(join(tmpdir(), "continuum-backlog-"));
  try {
    const project = "11111111-1111-4111-8111-111111111111";
    await writeFile(join(root, "CONTINUUM.md"), `project: ${project}`);
    const writes: Array<{session_id: string; idempotency_key: string}> = [];
    let online = false;
    const ctx = {
      cwd: root, home: root,
      env: { CONTINUUM_TOKEN: "ctm_" + "a".repeat(64), CONTINUUM_API_URL: "http://127.0.0.1:3101" },
      call: async (op: string, args: {session_id: string; idempotency_key: string; after_revision: number}) => {
        if (op === "start_session") return { persisted: true };
        if (op === "publish_progress") {
          if (!online) throw Error("offline");
          writes.push(args);
          return { persisted: true, revision: writes.length, id: project };
        }
        if (op === "get_project_state") return { updates: ["other agent"], next_revision: 3 };
        expect(op).toBe("get_project_updates");
        expect(args.after_revision).toBe(3);
        return { updates: ["new work"], next_revision: 4 };
      },
    } as unknown as CliContext;
    for (const summary of ["first", "second"]) {
      await writeFile(join(root, "report.json"), JSON.stringify({ summary }));
      await expect(projectSync(["publish", "report.json"], ctx)).rejects.toThrow("offline");
    }
    online = true;
    ctx.env.CONTINUUM_SYNC_HOOK_ACTIVE = "1";
    const startup = await projectSync(["start"], ctx);
    expect(writes).toHaveLength(1);
    expect(startup).toMatchObject({ updates: ["other agent"], pending_local: 1,
      session_id: writes[0].session_id, synchronized: false, acknowledgements: [{ revision: 1 }] });
    expect(await projectSync(["pull"], ctx)).toMatchObject({ updates: ["new work"], pending_local: 0 });
    expect(writes).toHaveLength(2);
    expect(writes[1].session_id).toBe(writes[0].session_id);
    expect(writes[1].idempotency_key).not.toBe(writes[0].idempotency_key);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}, 20000);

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

it("uses its acknowledged revision for the next write without skipping incremental reads", async () => {
 const root = await mkdtemp(join(tmpdir(), "continuum-separate-cursors-"));
 const project = "11111111-1111-4111-8111-111111111111";
 const writes: unknown[] = [];
 const reads: unknown[] = [];
 try {
  await writeFile(join(root, "CONTINUUM.md"), `project: ${project}`);
  await writeFile(join(root, "report.json"), JSON.stringify({ summary: "Checkpoint" }));
  const ctx = {
   cwd: root, home: root, env: { CONTINUUM_TOKEN: "ctm_" + "a".repeat(64) },
   call: async (op: string, args: { base_revision: number; after_revision: number }) => {
    if (op === "start_session") return { persisted: true };
    if (op === "publish_progress") {
     writes.push(args.base_revision);
     return { id: project, persisted: true, revision: writes.length, conflict: false };
    }
    reads.push(args.after_revision);
    return { updates: [], next_revision: writes.length };
   },
  } as unknown as CliContext;
  await projectSync(["publish", "report.json"], ctx);
  await projectSync(["publish", "report.json"], ctx);
  await projectSync(["pull"], ctx);
  expect(writes).toEqual([0, 1]);
  expect(reads).toEqual([0]);
 } finally {
  await rm(root, { recursive: true, force: true });
 }
});

it("acknowledges a durable Drive checkpoint while its remote upload is pending", async () => {
 const root = await mkdtemp(join(tmpdir(), "continuum-drive-ack-"));
 const project = "11111111-1111-4111-8111-111111111111";
 const token = "ctm_" + "a".repeat(64);
 const { bindStorage } = await import("../../server/storageBindings");
 let remote = false;
 const writes: string[] = [];
 try {
  bindStorage(root, project, {provider:"drive", token, drive_profile:"default", drive_account:"fixture"});
  await writeFile(join(root, "CONTINUUM.md"), `project: ${project}`);
  await writeFile(join(root, "report.json"), JSON.stringify({ summary: "Offline Drive checkpoint" }));
  const ctx = { cwd:root, home:root, env:{}, call:async(op:string) => {
   writes.push(op);
   return {id:project,revision:1,persisted:true,cloud_persisted:remote,pending_remote:!remote};
  }} as unknown as CliContext;
  await expect(projectSync(["publish", "report.json"], ctx)).resolves.toMatchObject({
   synchronized:false,pending_local:0,pending_remote:true,cloud_persisted:false,
  });
  remote = true;
  await expect(projectSync(["flush"], ctx)).resolves.toMatchObject({
   synchronized:true,pending_local:0,pending_remote:false,cloud_persisted:true,acknowledgements:[],
  });
  expect(writes.filter(op => op === "publish_progress")).toHaveLength(1);
 } finally {
  await rm(root, {recursive:true, force:true});
 }
});
