import {it,expect} from "vitest";
import {mkdtemp,mkdir,readFile,writeFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join,resolve} from "node:path";
import {execFileSync} from "node:child_process";

it("Cursor conversation and session events resolve to the same private queue label",async()=>{
 const root=await mkdtemp(join(tmpdir(),"continuum-hook-identity-"));
 try {
  await mkdir(join(root,"scripts"));await mkdir(join(root,"server"));
  await writeFile(join(root,"scripts/hook.mjs"),await readFile(resolve("scripts/project-sync-hook.mjs")));
  await writeFile(join(root,"server/cli.ts"),"console.log(JSON.stringify({argv:process.argv.slice(2)}));");
  const run=(payload:object)=>JSON.parse(execFileSync(process.execPath,[join(root,"scripts/hook.mjs"),"cursor","SessionStart"],{input:JSON.stringify(payload),encoding:"utf8",windowsHide:true})).additional_context;
  expect(run({session_id:"same-session"})).toBe(run({conversation_id:"same-session"}));
  expect(run({session_id:"same-session"})).not.toBe(run({conversation_id:"different-session"}));
  const event=(name:string)=>JSON.parse(execFileSync(process.execPath,[join(root,"scripts/hook.mjs"),"cursor",name],{input:'{}',encoding:"utf8",windowsHide:true}));
  const scoped=JSON.parse(execFileSync(process.execPath,[join(root,"scripts/hook.mjs"),"cursor","SessionStart","--ide"],{input:'{}',encoding:"utf8",windowsHide:true}));
  const payload = JSON.parse(scoped.additional_context.slice(scoped.additional_context.indexOf("{")));
  expect(JSON.parse(payload.result).argv.slice(-2)).toEqual(["--ide", "cursor"]);
  expect(event("UserPromptSubmit")).toEqual({continue:true});
  expect(event("flush")).toEqual({});
 } finally {
  expect(root.startsWith(join(tmpdir(),"continuum-hook-identity-"))).toBe(true);
  await rm(root,{recursive:true,force:true});
 }
});

it("Codex SessionEnd flushes queued reports using the scoped CLI", async () => {
  const root = await mkdtemp(join(tmpdir(), "continuum-hook-end-"));
  try {
    await mkdir(join(root, "scripts"));
    await mkdir(join(root, "server"));
    await writeFile(join(root, "scripts/hook.mjs"), await readFile(resolve("scripts/project-sync-hook.mjs")));
    const argsFile = join(root, "args.json");
    await writeFile(join(root, "server/cli.ts"), `import {writeFileSync} from 'node:fs'; writeFileSync(${JSON.stringify(argsFile)}, JSON.stringify(process.argv.slice(2)));`);
    const output = JSON.parse(execFileSync(process.execPath, [join(root, "scripts/hook.mjs"), "codex", "SessionEnd", "--ide"], {input: "{}", encoding: "utf8", windowsHide: true}));
    expect(JSON.parse(await readFile(argsFile, "utf8"))).toEqual(["sync", "flush", "--agent", "codex", "--ide", "codex"]);
    expect(output).toHaveProperty("systemMessage");
  } finally {
    expect(root.startsWith(join(tmpdir(), "continuum-hook-end-"))).toBe(true);
    await rm(root, { recursive: true, force: true });
  }
});
