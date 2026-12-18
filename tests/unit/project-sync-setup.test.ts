import { it, expect } from "vitest";
import { mkdtemp, writeFile, readFile, rm, mkdir, chmod } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { execFileSync } from "node:child_process";
it("opt-in adapters preserve existing instructions and remain repeatable and removable", async () => {
  const root = await mkdtemp(join(tmpdir(), "continuum-adapters-"));
  const file = join(root, "AGENTS.md");
  const run = (args: string[] = []) =>
    execFileSync(
      process.execPath,
      [resolve("scripts/setup-project-sync.mjs"), `--root=${root}`, ...args],
      { timeout: 10000, windowsHide: true },
    );
  try {
    await writeFile(file, "Existing instructions.\n");
    run();
    run();
    const content = await readFile(file, "utf8");
    expect(content).toContain("Existing instructions.");
    expect(content.match(/continuum-project-sync:start/g)).toHaveLength(1);
    expect(
      await readFile(
        join(root, ".kiro", "steering", "continuum-sync.md"),
        "utf8",
      ),
    ).toContain("inclusion: always");
    run(["--remove"]);
    expect(await readFile(file, "utf8")).not.toContain(
      "continuum-project-sync:start",
    );
    expect(await readFile(file, "utf8")).toContain("Existing instructions.");
  } finally {
    expect(root.startsWith(join(tmpdir(), "continuum-adapters-"))).toBe(true);
    await rm(root, { recursive: true, force: true });
  }
});

it("Cursor hook setup includes schema version and preserves unrelated handlers",async()=>{
 const root=await mkdtemp(join(tmpdir(),"continuum-cursor-schema-"));
 try {
  await mkdir(join(root,"bin"));await mkdir(join(root,".cursor"));
  const binary=join(root,"bin",process.platform==="win32"?"cursor.cmd":"cursor");
  await writeFile(binary,process.platform==="win32"?"@echo 3.32.25\r\n":"#!/bin/sh\nprintf '3.32.25\\n'\n");
  if(process.platform!=="win32")await chmod(binary,0o700);
  const file=join(root,".cursor/hooks.json");
  await writeFile(file,JSON.stringify({hooks:{stop:[{command:"existing-owner-command"}]}}));
  const run=(profile=false)=>execFileSync(process.execPath,[resolve("scripts/setup-project-sync.mjs"),`--root=${root}`,"--hooks=cursor",...(profile?["--ide=cursor"]:[])],{windowsHide:true,env:{...process.env,PATH:join(root,"bin")+(process.platform==="win32"?";":":")+process.env.PATH}});
  run();run();
  const config=JSON.parse(await readFile(file,"utf8"));
  expect(config.version).toBe(1);
  expect(config.hooks.stop).toHaveLength(2);
  expect(config.hooks.stop[0].command).toBe("existing-owner-command");
  expect(config.hooks.sessionStart).toHaveLength(1);
  run(true);
  run(true);
  const isolated=JSON.parse(await readFile(file,"utf8"));
  expect(isolated.hooks.sessionStart).toHaveLength(1);
  expect(isolated.hooks.sessionStart[0].command).toMatch(/cursor SessionStart --ide$/);
  expect(isolated.hooks.stop).toHaveLength(2);
  expect(isolated.hooks.stop[0].command).toBe("existing-owner-command");
  await writeFile(file,JSON.stringify({...config,version:99}));
  expect(() => run()).toThrow();
  expect(JSON.parse(await readFile(file,"utf8")).version).toBe(99);
 } finally {
  expect(root.startsWith(join(tmpdir(),"continuum-cursor-schema-"))).toBe(true);
  await rm(root,{recursive:true,force:true});
 }
});
