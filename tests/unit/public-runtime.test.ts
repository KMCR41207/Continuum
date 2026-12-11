import {it,expect} from 'vitest';
import {mkdtemp,mkdir,writeFile,readFile,rm} from 'node:fs/promises';
import {join} from 'node:path';import {tmpdir} from 'node:os';
import {runCommand,gatewayEnv,statePaths} from '../../server/cli';
it('public setup saves only selected storage, clears old login and gates IDE edits',async()=>{
 const home=await mkdtemp(join(tmpdir(),'continuum-public-'));
 try{
 const paths=statePaths(home);await mkdir(paths.dir);await writeFile(paths.token,'old-token');await writeFile(paths.device,'{}');
 const ctx={home,cwd:home,env:{},call:async()=>{throw Error('No network expected');}};
 await expect(runCommand(['setup-ide'],ctx)).rejects.toThrow(/approve/);
 await expect(runCommand(['configure-storage','--url','https://personal.example','--key','sb_secret_private'],ctx)).rejects.toThrow(/publishable/);
 await runCommand(['configure-storage','--url','https://personal.example','--key','sb_publishable_fixture'],ctx);
 const env=await gatewayEnv(home,{});expect(env.CONTINUUM_API_URL).toBeUndefined();expect(env.CONTINUUM_SUPABASE_URL).toBe('https://personal.example');
 await expect(readFile(paths.token)).rejects.toThrow();
 const central=await gatewayEnv(home,{CONTINUUM_API_URL:'https://explicit.example'});expect(central.CONTINUUM_API_URL).toBe('https://explicit.example');
 }finally{expect(home.startsWith(join(tmpdir(),'continuum-public-'))).toBe(true);await rm(home,{recursive:true,force:true});}
});

it('links the signed-in personal database from the hidden prompt and preserves the old login on failure', async () => {
 const home = await mkdtemp(join(tmpdir(), 'continuum-terminal-'));
 try {
  const { formatTerminalCredential, terminalConnectionsPath } = await import('../../src/lib/terminalLogin');
  const storage = { url: 'https://personal-test.supabase.co', key: 'sb_publishable_fixture' };
  const token = 'ctm_' + 'a'.repeat(64);
  const paths = statePaths(home);
  await mkdir(paths.dir);
  await writeFile(paths.token, 'existing-token');
  await writeFile(paths.device, JSON.stringify({ device_id: 'previous-device' }));
  const operations: string[] = [];
  let allowRegistration = false;
  const context = {
   home, cwd: home, env: {},
   openUrl: async (url: string) => {
    expect(new URL(url).pathname + new URL(url).search).toBe(terminalConnectionsPath);
    return true;
   },
   prompt: async (question: string) => {
    expect(question).toContain('hidden');
    return formatTerminalCredential(storage, token);
   },
   log: (line: string) => { expect(line).not.toContain(token); },
   gatewayFor: (credential: string, api?: string, destination?: typeof storage) => {
    expect(credential).toBe(token);
    expect(api).toBeUndefined();
    expect(destination).toEqual(storage);
    return async (operation: string) => {
     operations.push(operation);
     if (operation === 'test_connection') return { id: 'connection', provider: 'codex' };
     if (!allowRegistration) throw Error('registration failed');
     return { device_id: 'new-device' };
    };
   },
  };
  await expect(runCommand(['login'], context)).rejects.toThrow('registration failed');
  expect(await readFile(paths.token, 'utf8')).toBe('existing-token');
  expect(await readFile(paths.config, 'utf8').catch(() => null)).toBeNull();
  expect(JSON.parse(await readFile(paths.device, 'utf8'))).toMatchObject({ device_id: 'previous-device' });
  allowRegistration = true;
  await expect(runCommand(['login'], context)).resolves.toMatchObject({ logged_in: true, device_id: 'new-device' });
  const resolved = await gatewayEnv(home, {});
  expect(resolved.CONTINUUM_SUPABASE_URL).toBe(storage.url);
  expect(resolved.CONTINUUM_TOKEN).toBe(token);
  expect(operations).toEqual(['test_connection', 'register_device', 'test_connection', 'register_device']);
  await expect(runCommand(['login'], { ...context, env: { CONTINUUM_API_URL: 'https://override.example' } })).rejects.toThrow(/override/);
  await expect(runCommand(['login'], { ...context, prompt: async () => formatTerminalCredential({ ...storage, key: 'sb_secret_fake' }, token) })).rejects.toThrow(/Invalid terminal credential/);
 } finally {
  await rm(home, { recursive: true, force: true });
 }
});

it.skipIf(process.platform !== "win32")("reads the clipboard only after the user confirms copying", async () => {
 const home = await mkdtemp(join(tmpdir(), "continuum-clipboard-"));
 try {
  const { formatTerminalCredential } = await import("../../src/lib/terminalLogin");
  const storage = { url: "https://personal-test.supabase.co", key: "sb_publishable_fixture" };
  const token = "ctm_" + "b".repeat(64);
  let clipboardText = "node server/cli.ts login --clipboard";
  const context = {
   home, cwd: home, env: {},
   openUrl: async () => { throw Error("Unexpected browser launch"); },
   prompt: async (question: string) => {
    expect(question).toContain("press Enter without pasting");
    expect(clipboardText).toBe("node server/cli.ts login --clipboard");
    clipboardText = formatTerminalCredential(storage, token);
    return "";
   },
   exec: async (command: string, args: string[]) => {
    expect(command).toBe("powershell.exe");
    expect(args.at(-1)).toBe("Get-Clipboard -Raw");
    return { code: 0, stdout: clipboardText, stderr: "" };
   },
   gatewayFor: (credential: string, _api?: string, selected?: typeof storage) => {
    expect(credential).toBe(token);
    expect(selected).toEqual(storage);
    return async (operation: string) => operation === "test_connection"
      ? { id: "fixture", provider: "codex" } : { device_id: "fixture-device" };
   },
  };
  await expect(runCommand(["login", "--clipboard"], context)).resolves.toMatchObject({ logged_in: true });
  await expect(runCommand(["login", "--clipboard"], { ...context,
   prompt: async () => "",
   exec: async () => ({ code: 0, stdout: "node server/cli.ts login --clipboard", stderr: "" }),
  })).rejects.toThrow(/No Continuum credential/);
 } finally {
  await rm(home, { recursive: true, force: true });
 }
});

it("keeps the masked prompt open after empty or non-token input", async () => {
 const token = "ctm_" + "c".repeat(64);
 const inputs = ["", "copied command", token];
 const messages: string[] = [];
 const checked: string[] = [];
 await expect(runCommand(["login"], {
  env: {},
  openUrl: async () => false,
  prompt: async (question, showMask) => {
   expect(question).toContain("hidden");
   expect(showMask).toBe(true);
   const input = inputs.shift();
   if (input === undefined) throw Error("Unexpected repeated prompt");
   return input;
  },
  log: line => messages.push(line),
  gatewayFor: credential => async () => {
   checked.push(credential);
   throw Error("Stopped at credential validation");
  },
 })).rejects.toThrow("Stopped at credential validation");
 expect(checked).toEqual([token]);
 expect(messages.filter(line => line.startsWith("No valid credential"))).toHaveLength(2);
 expect(messages.join("\n")).not.toContain(token);
});

it("login to an explicit API replaces the default provider without reusing another token's device", async () => {
 const home = await mkdtemp(join(tmpdir(), "continuum-api-login-"));
 const paths = statePaths(home);
 const token = "ctm_" + "b".repeat(64);
 const api = "http://127.0.0.1:3102";
 const calls: string[] = [];
 try {
  await mkdir(paths.dir);
  await writeFile(paths.config, JSON.stringify({storage_provider:"drive",drive_profile:"old",drive_account:"account"}));
  await writeFile(paths.token, "ctm_" + "a".repeat(64));
  await writeFile(paths.device, JSON.stringify({device_id:"old-device"}));
  await expect(runCommand(["login", "--api", api, "--token", token], {
   home, env:{},
   gatewayFor: (credential, destination) => {
    expect(credential).toBe(token);
    expect(destination).toBe(api);
    return async op => {
     calls.push(op);
     return {id:"fixture",provider:"codex",device_id:"new-device"};
    };
   },
  })).resolves.toMatchObject({device_id:"new-device"});
  expect(calls).toEqual(["test_connection","register_device"]);
  expect(await gatewayEnv(home, {})).toMatchObject({CONTINUUM_API_URL:api,CONTINUUM_TOKEN:token});
  expect((await gatewayEnv(home, {})).CONTINUUM_STORAGE_PROVIDER).not.toBe("drive");
 } finally {
  await rm(home, {recursive:true, force:true});
 }
});
