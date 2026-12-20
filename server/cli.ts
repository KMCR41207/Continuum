#!/usr/bin/env node
/**
 * continuum — command-line access to Continuum memory for coding agents.
 *
 * The token comes from CONTINUUM_TOKEN or ~/.continuum/token (written by
 * `continuum login`, mode 0600). Requests go through the scoped-token gateway;
 * no Supabase service key is ever used here.
 */
import { execFile, spawn } from "node:child_process";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { chmod, mkdir, open, readFile, rm, stat, writeFile } from "node:fs/promises";
import { homedir, hostname, platform as osPlatform } from "node:os";
import { dirname, join, resolve } from "node:path";
import { createInterface } from "node:readline/promises";
import { clearLine, cursorTo } from "node:readline";
import { Writable } from "node:stream";
import { fileURLToPath, pathToFileURL } from "node:url";
import { AgentError, createGateway, type AgentCall } from "./gateway.ts";
import { captureCodingSession, type SessionProvider } from "./sessionCapture.ts";
import { findProjectConfig, isExcluded, type ProjectConfig } from "./projectConfig.ts";
import { conversationSchema, type ConversationInput } from "../src/lib/memory.ts";
import { parseExport } from "../src/lib/importParsers.ts";
import { projectSync } from "./projectSync.ts";
import { parseTerminalCredential, terminalConnectionsPath, terminalCredentialPrefix } from "../src/lib/terminalLogin.ts";
import type { StorageConnection } from "../src/lib/storageConnection.ts";
import { createIdeProjectGateway, disconnectRuntimeIde, ideProfileHome, ideProfiles, parseIdeProfile, readIdeProject, type IdeProfile } from "./ideProfiles.ts";

export const CLI_PATH = fileURLToPath(import.meta.url);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TOKEN = /^ctm_[0-9a-f]{64}$/;

export type CliContext = {
  call: AgentCall;
  home: string;
  installHome: string;
  ide?: IdeProfile;
  cwd: string;
  env: NodeJS.ProcessEnv;
  /** Replaced in tests; opens a URL in the user's browser. */
  openUrl: (url: string) => Promise<boolean>;
  /** Replaced in tests; reads one line from the terminal. */
  prompt: (question: string, showMask?: boolean) => Promise<string>;
  /** Builds a gateway for a freshly entered token (login), optionally at a new API URL. */
  gatewayFor: (token: string, apiUrl?: string, storage?: StorageConnection) => AgentCall;
  log: (line: string) => void;
  /** Runs an external program (used for `claude mcp …`); replaced in tests. */
  exec: (command: string, args: string[]) => Promise<{ code: number; stdout: string; stderr: string }>;
};

// ── local state (~/.continuum) ───────────────────────────────────────────────
export type LocalConfig = { storage_provider?: "local" | "supabase" | "drive"; drive_profile?:string;drive_account?:string;api_url?: string; app_url?: string; supabase_url?:string; supabase_key?:string };
export const statePaths = (home: string) => ({
  dir: join(home, ".continuum"),
  token: join(home, ".continuum", "token"),
  device: join(home, ".continuum", "device.json"),
  config: join(home, ".continuum", "config.json"),
});
async function readJson<T>(path: string): Promise<T | null> {
  try { return JSON.parse(await readFile(path, "utf8")) as T; } catch { return null; }
}
async function writePrivate(path: string, content: string) {
  await mkdir(dirname(path), { recursive: true, mode: 0o700 });
  await writeFile(path, content, { mode: 0o600 });
  await chmod(path, 0o600).catch(() => {});
}
export async function readToken(home: string, env: NodeJS.ProcessEnv): Promise<string | null> {
  if (env.CONTINUUM_TOKEN) return env.CONTINUUM_TOKEN.trim();
  try { return (await readFile(statePaths(home).token, "utf8")).trim() || null; } catch { return null; }
}
export const readLocalConfig = async (home: string) => (await readJson<LocalConfig>(statePaths(home).config)) || {};
export const readDevice = (home: string) => readJson<{ device_id: string; name: string; platform: string }>(statePaths(home).device);

/** Environment for the gateway: explicit env wins, then ~/.continuum. */
export async function gatewayEnv(home: string, env: NodeJS.ProcessEnv, token?: string | null): Promise<NodeJS.ProcessEnv> {
  const config = await readLocalConfig(home);
  const resolved = token ?? (await readToken(home, env));
  const merged: NodeJS.ProcessEnv = { ...env };
  merged.CONTINUUM_ROUTING_HOME=home;
  if (config.storage_provider === "local" && !env.CONTINUUM_STORAGE_PROVIDER && !env.CONTINUUM_API_URL && !env.CONTINUUM_SUPABASE_URL) {
    merged.CONTINUUM_STORAGE_PROVIDER = "local";
    merged.CONTINUUM_LOCAL_HOME = home;
  }
  if (resolved) merged.CONTINUUM_TOKEN = resolved;
  if(config.storage_provider==='drive'&&!env.CONTINUUM_STORAGE_PROVIDER&&!env.CONTINUUM_API_URL&&!env.CONTINUUM_SUPABASE_URL){
    merged.CONTINUUM_STORAGE_PROVIDER='drive';merged.CONTINUUM_LOCAL_HOME=home;merged.CONTINUUM_DRIVE_PROFILE=config.drive_profile;merged.CONTINUUM_DRIVE_ACCOUNT=config.drive_account;
  }
  if(merged.CONTINUUM_STORAGE_PROVIDER==='drive')return merged;
  if (merged.CONTINUUM_STORAGE_PROVIDER === "local") return merged;
  if(config.supabase_url && !env.CONTINUUM_API_URL && !env.CONTINUUM_SUPABASE_URL){merged.CONTINUUM_SUPABASE_URL=config.supabase_url;merged.CONTINUUM_SUPABASE_KEY=config.supabase_key;}
  if (resolved) merged.CONTINUUM_TOKEN = resolved;
  if (!merged.CONTINUUM_API_URL && !merged.CONTINUUM_SUPABASE_URL)
    merged.CONTINUUM_API_URL = config.api_url || "https://continuum-api-zr3h.onrender.com";
  return merged;
}

// ── argument helpers ─────────────────────────────────────────────────────────
function takeOption(args: string[], name: string): string | undefined {
  const index = args.findIndex((a) => a === name || a.startsWith(`${name}=`));
  if (index < 0) return undefined;
  const [arg] = args.splice(index, 1);
  if (arg.includes("=")) return arg.slice(arg.indexOf("=") + 1);
  const [value] = args.splice(index, 1);
  if (value === undefined || value.startsWith("--")) throw new Error(`${name} needs a value`);
  return value;
}
function takeFlag(args: string[], name: string): boolean {
  const index = args.indexOf(name);
  if (index < 0) return false;
  args.splice(index, 1);
  return true;
}
function takeBridgePort(args: string[]): number | undefined {
  const value = takeOption(args, "--port");
  if (value === undefined) return undefined;
  const port = Number(value);
  if (!/^\d+$/.test(value) || !Number.isInteger(port) || port < 1024 || port > 65535)
    throw Error("--port must be an integer between 1024 and 65535");
  return port;
}

// ── MCP client configuration ─────────────────────────────────────────────────
export const AGENTS = ["claude", "cursor", "codex"] as const;
export type AgentName = (typeof AGENTS)[number] | "kiro";
const AGENT_LABEL: Record<AgentName, string> = { claude: "Claude Code", cursor: "Cursor", codex: "Codex", kiro: "Kiro" };
export function agentConfigPaths(home: string): Record<AgentName, { dir: string; files: string[] }> {
  return {
    // Claude Code keeps user-scope servers in ~/.claude.json and rewrites that file
    // itself, so it is changed only through `claude mcp add-json/remove -s user`.
    claude: { dir: join(home, ".claude"), files: [join(home, ".claude.json")] },
    cursor: { dir: join(home, ".cursor"), files: [join(home, ".cursor", "mcp.json")] },
    // Codex reads TOML today; JSON is accepted for setups that use it.
    codex: { dir: join(home, ".codex"), files: [join(home, ".codex", "config.toml"), join(home, ".codex", "config.json")] },
    kiro: { dir: join(home, ".kiro", "settings"), files: [join(home, ".kiro", "settings", "mcp.json")] },
  };
}
export function mcpServerEntry(env: NodeJS.ProcessEnv = {}, ide?: IdeProfile) {
  const entry: { command: string; args: string[]; env?: Record<string, string> } = {
    command: process.execPath,
    args: [CLI_PATH, "mcp", "serve", ...(ide ? ["--ide", ide] : [])],
  };
  // Only non-secret endpoint settings; the token stays in ~/.continuum/token.
  if (!ide && env.CONTINUUM_API_URL) entry.env = { CONTINUUM_API_URL: env.CONTINUUM_API_URL };
  return entry;
}
function parseAgents(value: string | undefined): AgentName[] {
  if (!value) return [...AGENTS];
  const names = value.split(",").map((v) => v.trim().toLowerCase().replace(/^claude-code$/, "claude")).filter(Boolean);
  const unknown = names.filter((n) => !(ideProfiles as readonly string[]).includes(n));
  if (unknown.length) throw new Error(`Unknown agent(s): ${unknown.join(", ")}. Choose from ${ideProfiles.join(", ")}.`);
  return [...new Set(names)] as AgentName[];
}
const tomlString = (value: string) => JSON.stringify(value);
const TOML_HEADER = "[mcp_servers.continuum]";
function removeTomlBlock(text: string): string {
  const lines = text.split(/\r?\n/);
  const out: string[] = [];
  let skipping = false;
  for (const line of lines) {
    if (line.trim() === TOML_HEADER || line.trim().startsWith("[mcp_servers.continuum.")) { skipping = true; continue; }
    if (skipping && /^\s*\[/.test(line)) skipping = false;
    if (!skipping) out.push(line);
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trimEnd() + "\n";
}
function addTomlBlock(text: string, entry: ReturnType<typeof mcpServerEntry>): string {
  const block = [
    TOML_HEADER,
    `command = ${tomlString(entry.command)}`,
    `args = [${entry.args.map(tomlString).join(", ")}]`,
    ...(entry.env ? [`env = { ${Object.entries(entry.env).map(([k, v]) => `${k} = ${tomlString(v)}`).join(", ")} }`] : []),
  ].join("\n");
  const base = removeTomlBlock(text).trim();
  return (base ? `${base}\n\n` : "") + block + "\n";
}

type McpChange = { agent: AgentName; label: string; file: string | null; action: "written" | "removed" | "unchanged" | "not_found" | "error"; detail?: string; instructions?: string };
async function configureClaude(enable: boolean, entry: ReturnType<typeof mcpServerEntry>, home: string, exec: CliContext["exec"]): Promise<McpChange> {
  const label = AGENT_LABEL.claude;
  const file = join(home, ".claude.json");
  const json = JSON.stringify({ type: "stdio", ...entry });
  const command = enable ? ["mcp", "add-json", "continuum", json, "-s", "user"] : ["mcp", "remove", "continuum", "-s", "user"];
  let result: { code: number; stdout: string; stderr: string };
  try { result = await exec("claude", command); }
  catch {
    return enable
      ? { agent: "claude", label, file: null, action: "not_found", instructions: `The claude command was not found. Install Claude Code, then run:\nclaude mcp add-json continuum '${json}' -s user` }
      : { agent: "claude", label, file: null, action: "unchanged", detail: "claude command not found" };
  }
  const output = `${result.stdout}\n${result.stderr}`;
  if (result.code === 0) return { agent: "claude", label, file, action: enable ? "written" : "removed" };
  // Re-running `on` replaces the server so a moved checkout keeps working.
  if (enable && /already exists/i.test(output)) {
    const removed = await exec("claude", ["mcp", "remove", "continuum", "-s", "user"]);
    const added = removed.code === 0 ? await exec("claude", command) : removed;
    if (added.code === 0) return { agent: "claude", label, file, action: "written" };
    return { agent: "claude", label, file, action: "error", detail: (added.stderr || added.stdout).trim().slice(0, 300) };
  }
  if (!enable && /no .*found|not found|does not exist/i.test(output)) return { agent: "claude", label, file, action: "unchanged", detail: "not configured" };
  return { agent: "claude", label, file, action: "error", detail: output.trim().slice(0, 300) };
}

async function configureAgent(agent: AgentName, home: string, enable: boolean, entry: ReturnType<typeof mcpServerEntry>, exec: CliContext["exec"]): Promise<McpChange> {
  if (agent === "claude") return configureClaude(enable, entry, home, exec);
  const { dir, files } = agentConfigPaths(home)[agent];
  const label = AGENT_LABEL[agent];
  const serverName = agent === "kiro" ? "continuum-project" : "continuum";
  const existing = files.find((file) => existsSync(file));
  // Write only where the agent is installed (its folder exists).
  const file = existing || (existsSync(dir) ? files[0] : null);
  if (!file) {
    return enable
      ? { agent, label, file: null, action: "not_found", instructions: `${label} config folder ${dir} was not found. Add this to its MCP configuration:\n${JSON.stringify({ mcpServers: { [serverName]: entry } }, null, 2)}` }
      : { agent, label, file: null, action: "unchanged", detail: "not installed" };
  }
  const original = existing ? await readFile(file, "utf8") : "";
  let next: string;
  if (file.endsWith(".toml")) {
    next = enable ? addTomlBlock(original, entry) : removeTomlBlock(original);
  } else {
    let data: Record<string, unknown>;
    try { data = original.trim() ? JSON.parse(original) : {}; }
    catch { return { agent, label, file, action: "error", detail: "existing file is not valid JSON; it was left unchanged" }; }
    if (!data || typeof data !== "object" || Array.isArray(data)) return { agent, label, file, action: "error", detail: "existing file is not a JSON object; it was left unchanged" };
    if (data.mcpServers !== undefined && (!data.mcpServers || typeof data.mcpServers !== "object" || Array.isArray(data.mcpServers)))
      return { agent, label, file, action: "error", detail: "existing mcpServers is not an object; it was left unchanged" };
    const servers = (data.mcpServers ?? {}) as Record<string, unknown>;
    if (agent === "kiro") {
      if (Object.hasOwn(servers, serverName)) {
        const current = servers[serverName] as { command?: unknown; args?: unknown } | null;
        if (current?.command !== entry.command || JSON.stringify(current.args) !== JSON.stringify(entry.args))
          return { agent, label, file, action: "error", detail: `The existing ${serverName} entry differs from this installation and was preserved.` };
        if (enable) return { agent, label, file, action: "unchanged" };
      } else if (!enable) return { agent, label, file, action: "unchanged" };
    }
    if (enable) servers[serverName] = entry;
    else delete servers[serverName];
    data.mcpServers = servers;
    next = JSON.stringify(data, null, 2) + "\n";
  }
  if (next === original || (!enable && !existing)) return { agent, label, file, action: "unchanged" };
  // Keep one backup of the user's original file.
  if (agent !== "kiro" && existing && !existsSync(`${file}.continuum-backup`)) await writeFile(`${file}.continuum-backup`, original);
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, next);
  return { agent, label, file, action: enable ? "written" : "removed" };
}

// ── capture with CONTINUUM.md ────────────────────────────────────────────────
async function resolveProject(call: AgentCall, explicit: string | undefined, config: ProjectConfig | null): Promise<string | null> {
  const wanted = explicit ?? config?.project;
  if (!wanted) return null;
  if (UUID.test(wanted)) return wanted;
  const projects = (await call("list_projects", { limit: 100 })) as { id: string; name: string }[];
  const match = Array.isArray(projects) ? projects.find((p) => p.name.trim().toLowerCase() === wanted.trim().toLowerCase()) : undefined;
  if (!match) throw new Error(`Project "${wanted}" was not found or this token cannot access it.`);
  return match.id;
}

/** Normalized conversation(s) from a JSON file: one conversation, an array, or a ChatGPT/Claude/Grok export. */
export function conversationsFromJson(raw: unknown): ConversationInput[] {
  if (raw && typeof raw === "object" && !Array.isArray(raw) && "messages" in raw) return [conversationSchema.parse(raw)];
  if (Array.isArray(raw) && raw.length && raw.every((r) => r && typeof r === "object" && "messages" in r && "platform" in r))
    return raw.map((r) => conversationSchema.parse(r));
  return parseExport(raw).conversations;
}

export type CaptureGate = { skipped: true; reason: string } | { skipped: false; projectId: string | null; configDir: string | null };
export async function captureGate(file: string, cwd: string, call: AgentCall, explicitProject?: string): Promise<CaptureGate> {
  const found = findProjectConfig(cwd);
  if (found?.config.save === false) return { skipped: true, reason: `capture disabled by CONTINUUM.md (${found.dir})` };
  if (found && isExcluded(resolve(cwd, file), found.dir, found.config.exclude))
    return { skipped: true, reason: `${file} is excluded by CONTINUUM.md` };
  return { skipped: false, projectId: await resolveProject(call, explicitProject, found?.config ?? null), configDir: found?.dir ?? null };
}

// ── commands ─────────────────────────────────────────────────────────────────
export const USAGE = `continuum — Continuum memory from the command line

Usage: continuum <command> [options]   (add --json for machine-readable output)

  status                       Plan, usage, connected agents, queue and last sync
  login [--clipboard] [--conversation UUID] [--api URL] [--app URL]
                               Save a scoped token (opens Connections to create one)
  logout                       Revoke this token and remove it from this computer
  diagnose                     Check token presence, validity, and connection health
  search <query> [--project P] [--limit N]
                               Search approved memories
  capture <file.json> [--project P] [--dry-run]
                               Capture a conversation, a list of them, or a
                               ChatGPT/Claude/Grok export file
  capture <claude-code|codex|cursor> <session file> [project] [--dry-run]
                               Capture a coding-agent session
  mcp list                     List connections with provider, state and expiry
  mcp on  [--agents claude,cursor,codex]
                               Add Continuum to agent MCP config files
                               Requires a token — run \`continuum login\` first
  mcp off [--agents …]         Remove Continuum from agent MCP config files
  mcp serve                    Run the MCP server on stdio (used by agents)
  project-link create --project UUID --approve  Create a device-local project setup link
  connect SETUP_URL --client CLIENT --permission read|read-write --approve  Authorize a local stdio connection
  project-client list --project UUID  Check the last verified client read and publish
                               Requires CONTINUUM_TOKEN or \`continuum login\`
  --version                    Show runtime version (offline)
  configure-storage --url URL --key PUBLIC_KEY  Select personal Supabase storage
  configure-storage --provider local --approve [--name NAME]  Create an offline project
  configure-storage --provider drive --approve [--profile NAME]  Create a Drive preview project
  storage export|delete --project UUID [--approve]  Export or delete local project
  storage erase --project UUID --confirm UUID --approve  Explicitly erase selected local project
  storage restore --file BACKUP_JSON --approve  Restore into a clean local runtime
  storage import-drive-backup --file BACKUP_JSON --approve  Migrate a verified Drive backup to a clean Local runtime
  storage recover-restore --project UUID --approve  Recover an interrupted restore binding
  storage bridge --project UUID --origin ORIGIN --approve [--port PORT]  Pair a local browser client
  storage bridge --setup --origin ORIGIN --approve [--open]  Set up or reuse a single Local project
  storage clients|revoke|approve-memory --project UUID [--id ID] [--approve]
  drive connect --client-file PRIVATE_JSON [--profile NAME] [--account-email EMAIL]  Authorize Drive app data
  drive status|disconnect --approve [--profile NAME]  Inspect or revoke Drive access
  drive clear-queue --approve [--project UUID] [--profile NAME]  Stop pending Drive transfers; keep content
  drive erase --project UUID --confirm UUID --approve  Erase selected Drive project and cache
  drive join --project UUID --approve [--profile NAME]  Pair this device with a Drive project
  drive sync --project UUID  Retry pending Drive events and retrieve changes
  drive bridge --project UUID --origin ORIGIN --approve [--port PORT --capture --write --review --manage-queue]  Pair browser/extension with Drive
  drive review-memory --project UUID --id UUID --status approved|rejected --approve  Owner review
  drive export --project UUID  Export a logical snapshot of the selected Drive cache
  drive backup --project UUID --approve  Export a native Drive event backup
  drive restore --file PRIVATE_BACKUP.json --approve  Restore native events into a clean Drive project cache
  setup-ide --approve [--hooks codex,cursor]  Install project adapters
  --ide codex|cursor|claude|kiro  Use a separate credential and project binding
  projects                     List projects this token can access
  sync bind|start|pull|state|publish|end|flush|evidence  Versioned project synchronization
  sync bind UUID --refresh-credential  Verify and replace a Supabase project credential
  link list | create [private|approval|public] | join <code>
       | post <link> <message> | read <link> [since] | close <link>
  export <new-file.json>       Export approved memories
  help                         Show this help

CONTINUUM.md in a repository controls capture: save: false skips it,
project: Name assigns captures, exclude: [paths] skips matching files.
Token: CONTINUUM_TOKEN or ~/.continuum/token. API: CONTINUUM_API_URL or
~/.continuum/config.json (default http://127.0.0.1:3101).`;

/** Commands that run without a stored token or device. */
const LOCAL_COMMANDS = new Set(["--version", "drive", "storage", "configure-storage", "project-link", "project-client", "connect", "setup-ide", "sync", "help", "--help", "-h", "login", "logout", "mcp", "diagnose", "diagnostics"]);

export async function runCommand(argv: string[], context: AgentCall | Partial<CliContext>): Promise<unknown> {
  const ctx = toContext(context);
  const args = [...argv];
  const command = args.shift();
  const { call } = ctx;
  switch (command) {
    case "project-link": {
      const action = args.shift() ?? "";
      const project = takeOption(args, "--project");
      if (!project || !takeFlag(args, "--approve")) throw Error("Use project-link create|rotate|revoke --project UUID --approve");
      const origin = takeOption(args, "--origin") ?? (await readLocalConfig(ctx.home)).app_url ?? "https://continuum.stackweb.net";
      return (await import("./localProjectConnections.ts")).manageLocalProjectLink(ctx.home, project, action, origin);
    }
    case "connect": {
      const url = args.shift();
      const client = takeOption(args, "--client");
      const permission = takeOption(args, "--permission");
      if (!url || !client || !permission || !takeFlag(args, "--approve"))
        throw Error("Use connect SETUP_URL --client codex|cursor|claude-code|kiro --permission read|read-write --approve");
      const result = (await import("./localProjectConnections.ts")).authorizeLocalProjectClient(ctx.home, url, client, permission);
      return { ...result, transport: "stdio", mcp: { command: process.execPath, args: [CLI_PATH, "mcp", "serve", "--connection", result.connection_id] } };
    }
    case "project-client": {
      const action = args.shift();
      const project = takeOption(args, "--project");
      const id = action === "revoke" ? args.shift() : undefined;
      if (!project || (action !== "list" && (action !== "revoke" || !id || !takeFlag(args, "--approve"))))
        throw Error("Use project-client list --project UUID or project-client revoke CONNECTION_ID --project UUID --approve");
      return (await import("./localProjectConnections.ts")).manageLocalProjectClients(ctx.home, project, id);
    }
    case 'drive': {
      const action=args.shift(),profile=takeOption(args,'--profile')||'default';
      if(!/^[a-zA-Z0-9_-]{1,100}$/.test(profile))throw Error('Invalid Drive profile');
      const {DriveOAuth,parseDesktopClient}=await import('./driveOAuth.ts');
      const {osDriveCredentials}=await import('./driveCredentials.ts');
      const credentialStore=osDriveCredentials();
      const oauth=new DriveOAuth(credentialStore,profile);
      const metadataPath=join(statePaths(ctx.home).dir,'drive',profile+'.json');
      const metadata=await readJson<{account_id:string;scope:string;connected:boolean}>(metadataPath);
      if(action==='restore'){
        const file=takeOption(args,'--file');if(!file||!takeFlag(args,'--approve'))throw Error('Use --file PRIVATE_DRIVE_BACKUP.json --approve');
        if((await stat(file)).size>100*1024*1024)throw Error('Backup exceeds 100 MiB');
        const raw=JSON.parse(await readFile(file,'utf8'));if(!UUID.test(raw?.project?.id??''))throw Error('Invalid backup project UUID');
        const {readBinding,bindStorage}=await import('./storageBindings.ts');if(readBinding(ctx.home,raw.project.id))throw Error('Existing canonical binding was preserved; restore requires a clean project');
        const {driveAuthorization,driveCachePath}=await import('./driveRuntime.ts'),authorization=driveAuthorization(profile),credential=await authorization.credentials();
        const {DriveCache,inspectDriveBackup}=await import('./driveCache.ts'),{DriveTransport}=await import('./driveTransport.ts');inspectDriveBackup(raw,credential.account_id);const cache=new DriveCache(driveCachePath(ctx.home,credential.account_id),credential.account_id);
        try{
          // Discover existing remote state before accepting a restoration. Offline
          // destination verification must fail, never overwrite or select a fallback.
          await cache.sync(new DriveTransport(authorization,credential.account_id));
          const token='ctm_'+randomBytes(32).toString('hex'),result=cache.restoreBackup(raw,token);
          bindStorage(ctx.home,result.project_id,{provider:'drive',token,drive_profile:profile,drive_account:credential.account_id});
          return {...result,next:`continuum drive sync --project ${result.project_id}`,note:'Events are restored locally and queued, not yet confirmed in Google. If binding was interrupted, use drive join --project UUID --approve on the same authorized profile. Existing projects must use join instead of restore.'};
        }finally{cache.close();}
      }
      if(['bridge','review-memory','export','backup'].includes(action??'')){
        const project=takeOption(args,'--project');if(!project||!UUID.test(project))throw Error('--project UUID is required');
        const {readBinding}=await import('./storageBindings.ts');const binding=readBinding(ctx.home,project);
        if(binding?.provider!=='drive')throw Error('Project is not bound to Drive');
        const {driveAuthorization,driveCachePath,callDrive,reviewDriveMemory}=await import('./driveRuntime.ts');
        const authorization=driveAuthorization(binding.drive_profile!),credential=await authorization.credentials();
        if(credential.account_id!==binding.drive_account)throw Error('Drive account mismatch');
        if(action==='review-memory'){
          const id=takeOption(args,'--id'),status=takeOption(args,'--status');
          if(!takeFlag(args,'--approve')||!id||!['approved','rejected'].includes(status??''))throw Error('Owner review requires --id UUID --status approved|rejected --approve');
          return reviewDriveMemory(ctx.home,binding.drive_profile!,credential.account_id,binding.token,project,id,status as 'approved'|'rejected');
        }
        if(action==='export'||action==='backup'){
          if(action==='backup'&&!takeFlag(args,'--approve'))throw Error('Native backup contains selected project content, including pending proposals and retained conflicts. Use --approve and keep the output private.');
          const {DriveCache}=await import('./driveCache.ts');const cache=new DriveCache(driveCachePath(ctx.home,credential.account_id),credential.account_id);
          try{cache.local.invoke(binding.token,'get_project_state',{project_id:project});return action==='backup'?cache.exportBackup(project):cache.local.exportProject(project);}finally{cache.close();}
        }
        if(!takeFlag(args,'--approve'))throw Error('Approve this exact client origin with --approve');
        const origin=takeOption(args,'--origin');if(!origin)throw Error('--origin is required');
        const {startLocalBridge}=await import('./localBridge.ts');
        const bridge=await startLocalBridge({path:driveCachePath(ctx.home,credential.account_id),project,ownerToken:binding.token,origin,provider:'drive',port:takeBridgePort(args),
          permissions:{retrieval:true,capture:takeFlag(args,'--capture'),writing:takeFlag(args,'--write'),review:takeFlag(args,'--review'),backup:takeFlag(args,'--backup'),erase:takeFlag(args,'--erase'),clearQueue:takeFlag(args,'--manage-queue')},
          clearQueue:async()=>{
            if((await authorization.credentials()).account_id!==credential.account_id)throw Error('Drive account mismatch');
            const {DriveCache}=await import('./driveCache.ts');
            const cache=new DriveCache(driveCachePath(ctx.home,credential.account_id),credential.account_id);
            try{return cache.clearQueue(project);}finally{cache.close();}
          },
          nativeBackup:async()=>{const {DriveCache}=await import('./driveCache.ts');const cache=new DriveCache(driveCachePath(ctx.home,credential.account_id),credential.account_id);try{return cache.exportBackup(project);}finally{cache.close();}},
          erase:async confirmation=>{
            const {DriveCache}=await import('./driveCache.ts'),{DriveTransport}=await import('./driveTransport.ts'),{eraseDriveProject,forgetDestination}=await import('./storagePrivacy.ts');
            const cache=new DriveCache(driveCachePath(ctx.home,credential.account_id),credential.account_id);try{if((await authorization.credentials()).account_id!==credential.account_id)throw Error('Account mismatch');const result=await eraseDriveProject(cache,new DriveTransport(authorization,credential.account_id),project,confirmation);await forgetDestination(ctx.home,binding.token,{CONTINUUM_STORAGE_PROVIDER:'drive',CONTINUUM_DRIVE_ACCOUNT:credential.account_id});return result;}finally{cache.close();}
          },
          call:token=>async(op,body)=>callDrive(ctx.home,binding.drive_profile!,credential.account_id,token,op,body),
          review:(id,status)=>reviewDriveMemory(ctx.home,binding.drive_profile!,credential.account_id,binding.token,project,id,status)});
        const stop=()=>bridge.server.close();process.once('SIGINT',stop);process.once('SIGTERM',stop);
        return {provider:'drive',url:bridge.url,project_id:project,origin,pairing_code:bridge.pairCode,expires_at:bridge.expires_at,note:'Private one-use pairing code. Keep this runtime running. Drive remains canonical; offline writes stay in its local outbox.'};
      }
      if(action==='clear-queue'){
        if(!takeFlag(args,'--approve'))throw Error('Use --approve to clear pending transfers; stored local and Drive content remains');
        const project=takeOption(args,'--project');if(project&&!UUID.test(project))throw Error('Invalid project UUID');
        const credential=await oauth.credentials();const {DriveCache}=await import('./driveCache.ts');const {driveCachePath}=await import('./driveRuntime.ts');
        const cache=new DriveCache(driveCachePath(ctx.home,credential.account_id),credential.account_id);
        try{return cache.clearQueue(project);}finally{cache.close();}
      }
      if(action==='join'||action==='sync'){
        const project=takeOption(args,'--project');if(!project||!UUID.test(project))throw Error('--project UUID is required');
        if(action==='join'&&!takeFlag(args,'--approve'))throw Error('Use --approve to authorize this device for the Drive project');
        const {readBinding,bindStorage}=await import('./storageBindings.ts');
        const binding=readBinding(ctx.home,project);
        if(action==='join'&&binding)throw Error('Project already has canonical storage; no configuration was changed');
        if(action==='sync'&&binding?.provider!=='drive')throw Error('Project is not bound to Drive');
        const activeProfile=binding?.drive_profile??profile;
        const {driveAuthorization,driveCachePath}=await import('./driveRuntime.ts');
        const authorization=driveAuthorization(activeProfile),credential=await authorization.credentials();
        if(binding&&binding.drive_account!==credential.account_id)throw Error('Drive account mismatch; no fallback');
        const {DriveCache}=await import('./driveCache.ts');const {DriveTransport}=await import('./driveTransport.ts');
        const cache=new DriveCache(driveCachePath(ctx.home,credential.account_id),credential.account_id);
        try{
          if(binding)cache.local.invoke(binding.token,'get_project_state',{project_id:project});
          const status=await cache.sync(new DriveTransport(authorization,credential.account_id));
          if(action==='sync')return {provider:'drive',...status};
          const remoteProject=cache.local.database.prepare('SELECT name FROM projects WHERE id=?').get(project);
          if(!remoteProject)throw Error('Project not found in this Google account; publish its first checkpoint on the original device');
          const token='ctm_'+randomBytes(32).toString('hex');cache.attach(project,String(remoteProject.name),token);
          bindStorage(ctx.home,project,{provider:'drive',token,drive_profile:activeProfile,drive_account:credential.account_id});
          return {provider:'drive',project_id:project,configured:true,preview:true,next:`continuum sync bind ${project}`};
        }finally{cache.close();}
      }
      if(action==='connect'){
        const clientPath=takeOption(args,'--client-file');if(!clientPath)throw Error('Provide the private Continuum Desktop OAuth JSON with --client-file');
        const accountEmail = takeOption(args, '--account-email');
        if((await stat(clientPath)).size>16000)throw Error('OAuth configuration is too large');
        const client=parseDesktopClient(JSON.parse(await readFile(clientPath,'utf8')));
        if(process.platform==='win32'){
          try { await credentialStore.get(profile); }
          catch { throw Error('Continuum cannot access Windows Credential Manager. Verify that the Continuum Drive credential helper is permitted before authorizing Google Drive.'); }
        }
        const result=await oauth.authorize(client,ctx.openUrl,metadata?.account_id,accountEmail);
        await writePrivate(metadataPath,JSON.stringify(result));
        return {connected:true,account_id:result.account_id,scope:result.scope,profile,storage:'OS credential store',drive_sync_ready:false};
      }
      if(action==='status'){
        if(!metadata?.connected)return {connected:false,profile};
        const credential=await oauth.credentials();
        return {connected:true,account_id:credential.account_id,scope:credential.scope,expires_at:new Date(credential.expires_at).toISOString(),profile};
      }
      if(action==='disconnect'){
        if(!takeFlag(args,'--approve'))throw Error('Use --approve to revoke this Drive profile');
        const credential=await oauth.credentials();
        const {DriveCache}=await import('./driveCache.ts');const {driveCachePath}=await import('./driveRuntime.ts');
        const cache=new DriveCache(driveCachePath(ctx.home,credential.account_id),credential.account_id);
        try{cache.clearQueue();cache.local.database.prepare('UPDATE credentials SET revoked=1').run();}finally{cache.close();}
        const result=await oauth.disconnect();await writePrivate(metadataPath,JSON.stringify({...metadata,connected:false}));
        await (await import('./storagePrivacy.ts')).forgetDriveProfile(ctx.home,profile,credential.account_id);
        return {...result,remaining:'Drive event files and this account local cache, memories and projects remain. Other devices and backups remain. Stored OAuth credentials were removed.'};
      }
      if(action==='erase'){
        const project=takeOption(args,'--project'),confirmation=takeOption(args,'--confirm');
        if(!project||!takeFlag(args,'--approve')||confirmation!==project)throw Error('Use --project UUID --confirm SAME_UUID --approve to erase this selected Drive project');
        const credential=await oauth.credentials();
        const {readBinding}=await import('./storageBindings.ts');const binding=readBinding(ctx.home,project,true);
        if(binding?.provider!=='drive'||binding.drive_profile!==profile||binding.drive_account!==credential.account_id)throw Error('Selected project does not match this Drive profile');
        const {DriveCache}=await import('./driveCache.ts');const {driveCachePath}=await import('./driveRuntime.ts');const {DriveTransport}=await import('./driveTransport.ts');const {eraseDriveProject,forgetDestination}=await import('./storagePrivacy.ts');
        const cache=new DriveCache(driveCachePath(ctx.home,credential.account_id),credential.account_id);
        try{const result=await eraseDriveProject(cache,new DriveTransport(oauth,credential.account_id),project,confirmation);if(binding.token)await forgetDestination(ctx.home,binding.token,{CONTINUUM_STORAGE_PROVIDER:'drive',CONTINUUM_DRIVE_ACCOUNT:credential.account_id});return result;}finally{cache.close();}
      }
      throw Error('Use drive connect --client-file PRIVATE_JSON | status | disconnect --approve [--profile NAME]');
    }
    case 'storage': {
      const action = args.shift();
      if(action==='import-drive-backup'){
        const file=takeOption(args,'--file');
        if(!file||!takeFlag(args,'--approve'))throw Error('Use --file PRIVATE_DRIVE_BACKUP.json --approve');
        if((await stat(file)).size>100*1024*1024)throw Error('Backup exceeds 100 MiB');
        const {migrateDriveBackupToLocal}=await import('./driveToLocal.ts');
        const result=migrateDriveBackupToLocal(ctx.home,JSON.parse(await readFile(file,'utf8')));
        return {...result,next:`continuum sync bind ${result.project_id}`,note:'Drive and the source backup were preserved. Review the Local project before using it.'};
      }
      if(action==='restore'){
        if(!takeFlag(args,'--approve'))throw Error('Use --approve to restore project data with new credentials');
        const file=takeOption(args,'--file');if(!file)throw Error('--file BACKUP_JSON is required');
        if((await stat(file)).size>100*1024*1024)throw Error('Backup exceeds 100 MiB');
        const {restoreWithRecovery}=await import('./restoreRecovery.ts');
        const result=restoreWithRecovery(ctx.home,JSON.parse(await readFile(file,'utf8')));
        return {...result,next:`continuum sync bind ${result.project_id}`,note:'Original credentials were not restored. Review imported content before using it.'};
      }
      if(action==='recover-restore'){
        const project=takeOption(args,'--project');
        if(!project||!takeFlag(args,'--approve'))throw Error('Use --project UUID --approve to recover an unfinished restore');
        return (await import('./restoreRecovery.ts')).recoverLocalRestore(ctx.home,project);
      }
      let project = takeOption(args, '--project');
      const bridgeOrigin = action === 'bridge' ? takeOption(args, '--origin') : undefined;
      const bridgePort = action === 'bridge' ? takeBridgePort(args) : undefined;
      const openPairingPage = action === 'bridge' && takeFlag(args, '--open');
      if (action === 'bridge' && takeFlag(args, '--setup')) {
        if (project) throw Error('Choose either --setup or --project');
        if (!args.includes('--approve')) throw Error('Approve Local setup and browser pairing with --approve');
        if (!bridgeOrigin) throw Error('--origin is required');
        const { validateBridgeOrigin } = await import('./localBridge.ts');
        validateBridgeOrigin(bridgeOrigin);
        project = await (await import('./localSetup.ts')).selectLocalSetupProject(ctx.home);
      }
      const config = await readLocalConfig(ctx.home);
      if (!project || !UUID.test(project)) throw Error('Local storage requires --project UUID');
      const {readBinding}=await import('./storageBindings.ts');
      const binding=readBinding(ctx.home,project,action==='erase');
      if(binding?binding.provider!=='local':config.storage_provider!=='local')throw Error('Project is not configured for local storage');
      const { LocalStorage, localStoragePath } = await import('./localStorage.ts');
      const token = binding?.token ?? await readToken(ctx.home, ctx.env);
      if (!token && action!=='erase') throw Error('Local credential missing');
      const storage = new LocalStorage(localStoragePath(ctx.home));
      try {
        if(action==='erase'){
          if(!takeFlag(args,'--approve'))throw Error('Use --approve and --confirm PROJECT_UUID after reviewing the selected storage erasure list');
          const confirmation=takeOption(args,'--confirm')||'';const {eraseLocalProject,forgetDestination}=await import('./storagePrivacy.ts');
          const result=eraseLocalProject(storage,project,confirmation);if(token)await forgetDestination(ctx.home,token,{CONTINUUM_STORAGE_PROVIDER:'local'});return result;
        }
        if(!token)throw Error('Local credential missing');
        await storage.call(token)('get_project_state', { project_id: project });
        if (action === 'bridge') {
          if(!takeFlag(args,'--approve')) throw Error('Approve this client origin and project with --approve');
          const origin=bridgeOrigin;if(!origin)throw Error('--origin is required');
          const {startLocalBridge}=await import('./localBridge.ts');
          const pairingPage = openPairingPage ? new URL('/local', origin) : undefined;
          if (pairingPage && !['http:', 'https:'].includes(pairingPage.protocol)) throw Error('--open requires a website origin');
          const bridge=await startLocalBridge({path:localStoragePath(ctx.home),project,ownerToken:token,origin,port:bridgePort,permissions:{retrieval:true,capture:takeFlag(args,'--capture'),writing:takeFlag(args,'--write'),review:takeFlag(args,'--review'),backup:takeFlag(args,'--backup'),erase:takeFlag(args,'--erase')},erase:async confirmation=>{const {eraseLocalProject,forgetDestination}=await import('./storagePrivacy.ts');const active=new LocalStorage(localStoragePath(ctx.home));try{const result=eraseLocalProject(active,project,confirmation);await forgetDestination(ctx.home,token,{CONTINUUM_STORAGE_PROVIDER:'local'});return result;}finally{active.close();}}});
          const stop=()=>bridge.server.close();process.once('SIGINT',stop);process.once('SIGTERM',stop);
          if (pairingPage) {
            pairingPage.hash = new URLSearchParams({ pair: bridge.pairCode, endpoint: bridge.url }).toString();
            const opened = await ctx.openUrl(pairingPage.href).catch(() => false);
            ctx.log(opened ? 'Continuum opened the browser. Click Connect selected storage. Keep this terminal open.' : 'Open the Local setup page and paste the pairing_code shown below. Keep this terminal open.');
          }
          return {provider:'local',url:bridge.url,project_id:project,origin,pairing_code:bridge.pairCode,expires_at:bridge.expires_at,note:'Private one-use pairing code. If the browser does not open, paste pairing_code on the Local setup page within five minutes. Keep this terminal open.'};
        }
        if(action==='approve-memory'&&takeFlag(args,'--approve')){const id=takeOption(args,'--id');if(!id)throw Error('--id is required');storage.approveMemory(project,id);return {approved:true,id};}
        if(action==='clients')return storage.database.prepare('SELECT hash AS id,retrieval,writing,capture,revoked FROM credentials WHERE project_id=?').all(project);
        if(action==='revoke'&&takeFlag(args,'--approve')){
          const id=takeOption(args,'--id');if(!id||!/^[a-f0-9]{64}$/.test(id))throw Error('Credential ID required');
          const result=storage.database.prepare('UPDATE credentials SET revoked=1 WHERE hash=? AND project_id=?').run(id,project);
          return {revoked:result.changes===1,id};
        }
        if (action === 'export') return storage.exportProject(project);
        if (action === 'delete' && takeFlag(args, '--approve')) {
          storage.deleteProject(project); return { deleted: true, project_id: project };
        }
        throw Error('Use storage export --project UUID or storage delete --project UUID --approve');
      } finally { storage.close(); }
    }
    case '--version':return {version:JSON.parse(await readFile(new URL('../package.json',import.meta.url),'utf8')).version};
    case 'configure-storage': {
      const provider = takeOption(args, '--provider') || 'supabase';
      if (ctx.ide && provider !== "supabase") throw Error("Use the existing Local or Drive setup for that provider");
      const approved = takeFlag(args, '--approve');
      const config = await readLocalConfig(ctx.home);
      if(provider==='drive'){
        if(!approved)throw Error('Use --approve to select the Drive preview; existing data will not be copied');
        const profile=takeOption(args,'--profile')||'default';
        const {driveAuthorization,driveCachePath}=await import('./driveRuntime.ts');
        const {DriveCache}=await import('./driveCache.ts');
        const authorization=driveAuthorization(profile),credential=await authorization.credentials();
        const token='ctm_'+randomBytes(32).toString('hex'),project=randomUUID();
        const cache=new DriveCache(driveCachePath(ctx.home,credential.account_id),credential.account_id);
        try{cache.attach(project,takeOption(args,'--name')||'Drive project',token);
          const {bindStorage}=await import('./storageBindings.ts');
          bindStorage(ctx.home,project,{provider:'drive',token,drive_profile:profile,drive_account:credential.account_id});
          await writePrivate(statePaths(ctx.home).config,JSON.stringify({storage_provider:'drive',drive_profile:profile,drive_account:credential.account_id}));
          await writePrivate(statePaths(ctx.home).token,token);await rm(statePaths(ctx.home).device,{force:true});
          return {configured:true,provider:'drive',preview:true,project_id:project,account_id:credential.account_id,next:`continuum sync bind ${project}`,note:'Source preview. Live Google authorization and cross-device acceptance remain required.'};
        }finally{cache.close();}
      }
      if (provider === 'local') {
        if (!approved) throw Error('Use --approve to select local storage; existing cloud data will not be copied');
        const project = await (await import('./localSetup.ts')).setupLocalProject(ctx.home, takeOption(args, '--name') || 'Local project');
        if (!config.storage_provider && !config.api_url && !config.supabase_url && !await readToken(ctx.home, ctx.env)) {
          const token = (await import('./storageBindings.ts')).readBinding(ctx.home, project)!.token;
          await writePrivate(statePaths(ctx.home).config, JSON.stringify({ storage_provider: 'local' }));
          await writePrivate(statePaths(ctx.home).token, token);
          await rm(statePaths(ctx.home).device, { force: true });
        }
        return { configured: true, storage_status: 'readback_verified', provider: 'local', project_id: project, login_required: false, next: `continuum sync bind ${project}`, browser_bridge: true, note:'Start and approve storage bridge separately to pair a browser.' };
      }
      if (provider !== 'supabase') throw Error('Provider unavailable; no storage selection changed');
      if (config.storage_provider && config.storage_provider!=='supabase' && !approved) throw Error('Use --approve to select Supabase; existing data will not be copied');
      const url=takeOption(args,'--url');const key=takeOption(args,'--key');
      if(!url||!key)throw Error('Use configure-storage --url <Supabase URL> --key <publishable key>');
      createGateway({CONTINUUM_SUPABASE_URL:url,CONTINUUM_SUPABASE_KEY:key,CONTINUUM_TOKEN:'configuration-validation'});
      delete config.api_url;config.storage_provider='supabase';config.supabase_url=url;config.supabase_key=key;
      await writePrivate(statePaths(ctx.home).config,JSON.stringify(config));
      await rm(statePaths(ctx.home).token,{force:true});await rm(statePaths(ctx.home).device,{force:true});
      return {configured:true,login_required:true};
    }
    case 'setup-ide': {
      if(!takeFlag(args,'--approve'))throw Error('Review setup, then pass --approve to allow project instruction/hook changes.');
      const hooks=takeOption(args,'--hooks');const remove=takeFlag(args,'--remove');
      if (ctx.ide && hooks && hooks !== ctx.ide) throw Error("Hooks must match the selected IDE profile");
      const script=fileURLToPath(new URL('../scripts/setup-project-sync.mjs',import.meta.url));
      const result=await ctx.exec(process.execPath,[script,`--root=${ctx.cwd}`,...(hooks?[`--hooks=${hooks}`]:[]),...(ctx.ide?[`--ide=${ctx.ide}`]:[]),...(remove?['--remove']:[])]);
      if(result.code!==0)throw Error('IDE setup failed; check installed versions and configuration.');
      return {configured:true,details:result.stdout};
    }
    case "sync": return projectSync(args, ctx);
    case undefined:
    case "help":
    case "--help":
    case "-h":
      return { usage: USAGE };
    case "connect":
    case "diagnostics":
      return call("test_connection");
    case "diagnose": {
      let token: string | null = null;
      try { token = await readToken(ctx.home, ctx.env); } catch { /* ignore */ }
      if (ctx.ide) {
        const project = await readIdeProject(ctx.home);
        const binding = project ? (await import("./storageBindings.ts")).readBinding(ctx.home, project) : null;
        if (binding && binding.provider !== "supabase") token = binding.token;
      }
      const tokenPresent = Boolean(token);
      const tokenValid = tokenPresent && /^ctm_[0-9a-f]{64}$/.test(token!);
      let connection: Record<string, unknown> | null = null;
      let connectionError: string | null = null;
      if (tokenValid) {
        try { connection = (await call("test_connection")) as Record<string, unknown>; }
        catch (e) { connectionError = e instanceof Error ? e.message : String(e); }
      }
      return {
        token_present: tokenPresent,
        token_valid: tokenValid,
        token_hint: token ? `${token.slice(0, 8)}…` : null,
        connected: connection !== null,
        connection_error: connectionError,
        permissions: connection ? connection.permissions ?? { capture: connection.capture, retrieval: connection.retrieval, writing: connection.writing } : null,
        advice: !tokenPresent
          ? "Run `continuum login` to set a token."
          : !tokenValid
            ? "Token format is invalid. It should start with ctm_ followed by 64 hex characters."
            : connectionError
              ? `Connection failed: ${connectionError}. Check your endpoint and token.`
              : "Everything looks good.",
      };
    }
    case "status": {
      const [connection, workspace] = await Promise.all([call("test_connection"), call("workspace_status")]);
      const device = await readDevice(ctx.home);
      return { ...(workspace as Record<string, unknown>), permissions: connection, device_id: device?.device_id ?? null };
    }
    case "login": return login(args, ctx);
    case "logout":
    case "disconnect": return logout(ctx);
    case "projects": return call("list_projects");
    case "search": {
      const project = takeOption(args, "--project");
      const limit = takeOption(args, "--limit");
      const query = args.join(" ").trim();
      if (!query) throw new Error("Usage: search <query> [--project P] [--limit N]");
      const projectId = await resolveProject(call, project, null);
      return call("search_memory", { query, ...(projectId ? { project_id: projectId } : {}), ...(limit ? { limit: Number(limit) } : {}) });
    }
    case "import":
    case "capture": return capture(command, args, ctx);
    case "mcp": {
      const action = args.shift();
      const requested = takeOption(args, "--agents");
      if (action === "list") return call("list_connections");
      const agents = parseAgents(requested ?? ctx.ide);
      if (agents.includes("kiro") && ctx.ide !== "kiro") throw Error("Use --ide kiro to configure Kiro's scoped MCP connection");
      if (ctx.ide && agents.some(agent => agent !== ctx.ide)) throw Error("MCP registration must match the selected IDE profile");
      if (action === "on" || action === "off") {
        if (action === "on" && !ctx.env.CONTINUUM_TOKEN && !(ctx.ide && await readIdeProject(ctx.home))) {
          ctx.log("[continuum] Warning: No token found. Run `continuum login` first or set CONTINUUM_TOKEN before enabling MCP, so the server can authenticate.");
        }
        const entry = mcpServerEntry(ctx.env, ctx.ide);
        const changes: McpChange[] = [];
        for (const agent of agents) changes.push(await configureAgent(agent, ctx.installHome, action === "on", entry, ctx.exec));
        return { action, entry, changes };
      }
      throw new Error("Usage: mcp list | mcp on [--agents claude,cursor,codex] | mcp off [--agents …] | mcp serve");
    }
    case "link": {
      const action = args.shift();
      if (action === "list") return call("list_links");
      if (action === "create") return call("create_link", { type: args[0] || "private", ...(args[1] ? { name: args.slice(1).join(" ") } : {}) });
      if (action === "join" && args[0]) return call("join_link", { code: args[0] });
      if (action === "post" && args[0] && args.length >= 2) return call("post_to_link", { link_id: args[0], content: args.slice(1).join(" ") });
      if (action === "read" && args[0]) return call("read_link", { link_id: args[0], ...(args[1] ? { since: args[1] } : {}) });
      if (action === "close" && args[0]) return call("close_link", { link_id: args[0] });
      throw new Error("Usage: link list | link create [private|approval|public] [name] | link join <code> | link post <link UUID> <message> | link read <link UUID> [since ISO time] | link close <link UUID>");
    }
    case "export": {
      if (!args[0]) throw new Error("Usage: export <new-output.json>");
      const memories: unknown[] = [];
      for (let offset = 0; ; offset += 100) {
        const batch = await call("export_memories", { offset, limit: 100 });
        if (!Array.isArray(batch)) throw new Error("Invalid export response");
        memories.push(...batch);
        if (batch.length < 100) break;
      }
      await writeFile(args[0], JSON.stringify({ exported_at: new Date().toISOString(), memories }, null, 2), { flag: "wx", mode: 0o600 });
      return { exported: memories.length, file: args[0] };
    }
    default:
      throw new Error(`Unknown command "${command}".\n\n${USAGE}`);
  }
}

async function capture(command: string, args: string[], ctx: CliContext) {
  const dryRun = takeFlag(args, "--dry-run");
  const project = takeOption(args, "--project");
  const sessionProvider = args[0] === "claude-code" ? "claude" : args[0];
  // Coding-agent sessions: capture <claude-code|codex|cursor> <file> [project]
  if (command === "capture" && ["claude", "codex", "cursor"].includes(sessionProvider) && args[1]) {
    const [, file, positional] = args;
    if (args.length > 3 || (positional !== undefined && project !== undefined)) throw new Error("Usage: capture <claude-code|codex|cursor> <session.jsonl|export.md> [project] [--dry-run]");
    const gate = await captureGate(file, ctx.cwd, dryRun ? offline : ctx.call, project ?? positional);
    if (gate.skipped) { ctx.log(`[continuum] ${gate.reason}`); return { skipped: true, reason: gate.reason, uploaded: false }; }
    return captureCodingSession(sessionProvider as SessionProvider, file, gate.projectId ?? undefined, ctx.call, dryRun);
  }
  const [file, positional] = args;
  if (!file || args.length > 2) throw new Error("Usage: capture <file.json> [--project P] [--dry-run]");
  const gate = await captureGate(file, ctx.cwd, dryRun ? offline : ctx.call, project ?? positional);
  if (gate.skipped) { ctx.log(`[continuum] ${gate.reason}`); return { skipped: true, reason: gate.reason, uploaded: false }; }
  const path = resolve(ctx.cwd, file);
  const info = await stat(path);
  if (!info.isFile() || info.size > 20_000_000) throw new Error("Capture file must be a JSON file no larger than 20 MB");
  let raw: unknown;
  try { raw = JSON.parse(await readFile(path, "utf8")); } catch { throw new Error(`${file} is not valid JSON`); }
  const conversations = conversationsFromJson(raw);
  if (!conversations.length) throw new Error("No conversations with text messages were found");
  const summary = { file, conversations: conversations.length, messages: conversations.reduce((n, c) => n + c.messages.length, 0), project_id: gate.projectId };
  if (dryRun) return { ...summary, uploaded: false, titles: conversations.map((c) => c.title) };
  const results: { title: string; id?: string; duplicate?: boolean; proposals?: number; error?: string }[] = [];
  for (const conversation of conversations) {
    try {
      const result = (await ctx.call("capture_conversation", { project_id: gate.projectId, conversation })) as { id: string; duplicate: boolean; proposals: number };
      results.push({ title: conversation.title, ...result });
    } catch (error) {
      results.push({ title: conversation.title, error: error instanceof Error ? error.message : "Capture failed" });
    }
  }
  return {
    ...summary,
    uploaded: true,
    imported: results.filter((r) => r.id && !r.duplicate).length,
    duplicates: results.filter((r) => r.duplicate).length,
    failed: results.filter((r) => r.error).length,
    results,
  };
}
const offline: AgentCall = async () => { throw new Error("A dry run cannot contact Continuum; pass a project UUID instead of a name."); };

async function login(args: string[], ctx: CliContext) {
  const paths = statePaths(ctx.home);
  const config = await readLocalConfig(ctx.home);
  const api = takeOption(args, "--api");
  const app = takeOption(args, "--app");
  const conversationId = takeOption(args, "--conversation");
  const projectId = takeOption(args, "--project");
  if (conversationId && !UUID.test(conversationId)) throw new Error("Use the conversation ID from Chat Links.");
  if (projectId && !UUID.test(projectId)) throw Error("Use the project UUID from Connections");
  const tokenArgument = takeOption(args, "--token");
  let token = tokenArgument || "";
  const clipboard = takeFlag(args, "--clipboard");
  if (clipboard && token) throw new Error("Choose either clipboard login or a token argument.");
  let storage: StorageConnection | undefined;
  if (api) {
    config.api_url = new URL(api).toString().replace(/\/$/, "");
    config.storage_provider = "supabase";
    delete config.supabase_url;
    delete config.supabase_key;
    delete config.drive_account;
    delete config.drive_profile;
  }
  if (app) config.app_url = new URL(app).toString().replace(/\/$/, "");
  if (clipboard) {
    if (osPlatform() !== "win32") throw new Error("Clipboard login is available on Windows. Run continuum login for the hidden prompt.");
    await ctx.prompt("Click Copy token in Continuum, then return here and press Enter without pasting: ");
    const copied = await ctx.exec("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", "Get-Clipboard -Raw"])
      .catch(() => null);
    if (!copied || copied.code !== 0)
      throw new Error("Could not read the clipboard. Copy the credential in Connections and try again.");
    token = copied.stdout.trim();
    if (!TOKEN.test(token) && !token.startsWith(terminalCredentialPrefix))
      throw new Error("No Continuum credential was found in the clipboard. Run the command first, then click Copy token in Continuum before pressing Enter.");
  } else if (!token) {
    const url = new URL(conversationId ? "/app/connections" : terminalConnectionsPath, config.app_url || ctx.env.CONTINUUM_APP_URL || "https://continuum.stackweb.net");
    if (conversationId) url.searchParams.set("ide_chat", conversationId);
    if (projectId) url.searchParams.set("project", projectId);
    if (ctx.ide) url.searchParams.set("client", ctx.ide);
    const opened = await ctx.openUrl(url.href).catch(() => false);
    ctx.log(opened ? `Opened ${url}` : `Open this page to approve terminal access: ${url}`);
    ctx.log(conversationId ? "Approve the prefilled connection in Continuum, click Copy token, then paste here and press Enter." : "Continue with your signed-in account. Approve project access and paste the terminal credential or scoped token here.");
    if (osPlatform() === "win32") ctx.log("If terminal paste does not work, cancel with Ctrl+C and run continuum login --clipboard. It will tell you when to copy the credential.");
    for (;;) {
      token = (await ctx.prompt("Continuum credential (hidden): ", true)).trim();
      if (TOKEN.test(token) || token.startsWith(terminalCredentialPrefix)) break;
      ctx.log("No valid credential received. Use Copy token in Continuum and paste at the credential prompt, or press Ctrl+C to cancel.");
    }
  }
  if (!tokenArgument && token.startsWith(terminalCredentialPrefix)) {
    if (api || ctx.env.CONTINUUM_API_URL || ctx.env.CONTINUUM_SUPABASE_URL ||
        ctx.env.CONTINUUM_SUPABASE_KEY || ctx.env.CONTINUUM_STORAGE_PROVIDER || ctx.env.CONTINUUM_TOKEN) {
      throw new Error("This terminal has explicit Continuum destination or token settings. Clear those overrides in this terminal, then run login again to use the browser account.");
    }
    ({ storage, token } = parseTerminalCredential(token));
    config.storage_provider = "supabase";
    config.supabase_url = storage.url;
    config.supabase_key = storage.key;
    delete config.api_url;
    delete config.drive_account;
    delete config.drive_profile;
  }
  if (!TOKEN.test(token)) throw new Error("That is not a Continuum token. Tokens start with ctm_ followed by 64 hex characters.");
  const call = ctx.gatewayFor(token, api ? config.api_url : undefined, storage);
  const connection = (await call("test_connection")) as Record<string, unknown>;
  if (ctx.ide && (connection.retrieval !== true || connection.global_access !== false ||
      !Array.isArray(connection.project_ids) || connection.project_ids.length !== 1 ||
      (projectId && connection.project_ids[0] !== projectId)))
    throw Error("Use a read-enabled credential scoped to only this IDE's selected project");
  if (conversationId) {
    const rows = await call("get_conversation", { id: conversationId });
    if (!Array.isArray(rows) || !rows.some(row => row?.id === conversationId && Array.isArray(row.messages))) {
      throw new Error("This connection cannot read the selected chat. Check its project and conversation permissions.");
    }
  }
  const lockPath = join(ctx.installHome, ".continuum", "ides",
    createHash("sha256").update(token).digest("hex") + ".login.lock");
  if (ctx.ide) await mkdir(dirname(lockPath), { recursive: true, mode: 0o700 });
  const lock = ctx.ide ? await open(lockPath, "wx", 0o600).catch(error => {
    if (error.code === "EEXIST") throw Error("Another login with this credential is finishing. Try again after it exits.");
    throw error;
  }) : undefined;
  try {
    if (ctx.ide) {
      for (const ide of ideProfiles) {
        if (ide !== ctx.ide && await readToken(ideProfileHome(ctx.installHome, ide), {}) === token)
          throw Error("This credential already belongs to another IDE. Create a separate scoped credential.");
      }
    }
    const savedToken = await readToken(ctx.home, {});
    let device = storage || api || savedToken !== token ? null : await readDevice(ctx.home);
    if (!device) {
      const name = [hostname() || "computer", ctx.ide].filter(Boolean).join(" / ").slice(0, 100);
      const platform = osPlatform();
      const registered = (await call("register_device", { name, platform })) as { device_id: string };
      device = { device_id: registered.device_id, name, platform };
    }
    await writePrivate(paths.config, JSON.stringify(config, null, 2) + "\n");
    await writePrivate(paths.device, JSON.stringify(device, null, 2) + "\n");
    await writePrivate(paths.token, `${token}\n`);
    return { logged_in: true, connection: { id: connection.id, provider: connection.provider }, device_id: device.device_id, token_file: paths.token };
  } finally {
    if (lock) {
      await lock.close();
      await rm(lockPath, { force: true });
    }
  }
}

async function logout(ctx: CliContext) {
  if (ctx.ide) {
    const disconnected = await disconnectRuntimeIde(ctx.home, ctx.installHome, ctx.ide);
    if (disconnected) return disconnected;
  }
  const paths = statePaths(ctx.home);
  const token=await readToken(ctx.home,ctx.env);
  const env=await gatewayEnv(ctx.home,ctx.env,token);
  let revoked = false;
  try { await ctx.call("disconnect"); revoked = true; }
  catch { ctx.log('[continuum] Remote revocation was not confirmed. Revoke the credential in Connections; stored content remains.'); }
  const privacy=token ? await (await import('./storagePrivacy.ts')).forgetDestination(ctx.home,token,env) : {};
  await rm(paths.token, { force: true });
  await rm(paths.device, { force: true });
  return { logged_out: true, revoked,...privacy };
}

/** Records the heartbeat; a revoked device loses its stored token. */
export async function heartbeat(ctx: CliContext): Promise<void> {
  const device = await readDevice(ctx.home);
  if (!device) return;
  try {
    await ctx.call("device_heartbeat", { device_id: device.device_id });
  } catch (error) {
    if (error instanceof AgentError && error.code === "device_revoked") {
      const paths = statePaths(ctx.home);
      await rm(paths.token, { force: true });
      await rm(paths.device, { force: true });
      throw new Error("This device was revoked in Continuum → Devices. Run `continuum login` to connect it again.");
    }
    // Offline or older server: heartbeats are best effort.
  }
}

// ── output ───────────────────────────────────────────────────────────────────
const when = (value: unknown) => (typeof value === "string" && value ? new Date(value).toLocaleString() : "never");
export function render(command: string | undefined, sub: string | undefined, data: unknown): string {
  if (data && typeof data === "object" && "usage" in data && typeof (data as { usage: unknown }).usage === "string") return (data as { usage: string }).usage;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const d: any = data;
  if (command === "status") {
    const u = d.usage || {};
    const agents = (d.agents || []) as { provider: string; name: string; state: string; last_activity_at: string | null }[];
    return [
      `Continuum — ${d.workspace?.name ?? "workspace"}`,
      `Plan:        ${d.plan?.id ?? "free"} (${d.plan?.status ?? "unconfigured"})`,
      `Usage:       ${u.memories ?? 0} memories (${u.pending_memories ?? 0} pending review) · ${u.conversations ?? 0} conversations · ${u.projects ?? 0} projects · ${u.requests_30d ?? 0} requests in 30 days`,
      `This token:  ${d.connection?.name} (${d.connection?.provider}) · ${d.connection?.state} · expires ${when(d.connection?.expires_at)}`,
      `Agents (${agents.length}):${agents.length ? "" : " none"}`,
      ...agents.map((a) => `  • ${a.name} (${a.provider}) — ${a.state}, last active ${when(a.last_activity_at)}`),
      `Queue:       ${d.pending_jobs ?? 0} pending job(s)`,
      `Last sync:   ${when(d.last_sync_at)}`,
      `Device:      ${d.device_id ?? "not registered (run continuum login)"}`,
    ].join("\n");
  }
  if (command === "search" && Array.isArray(data)) {
    if (!data.length) return "No matching memories.";
    return data.map((m: any, i: number) => {
      const source = m.sources?.[0];
      return `${i + 1}. [${m.category}] ${m.content}${source ? `\n   from “${source.title}” (${source.platform})` : ""}`;
    }).join("\n");
  }
  if (command === "mcp" && sub === "list" && Array.isArray(data)) {
    return data.length
      ? data.map((c: any) => `${c.current ? "*" : " "} ${c.provider.padEnd(11)} ${c.name.padEnd(24)} ${c.state.padEnd(9)} expires ${when(c.expires_at)}`).join("\n")
      : "No connections.";
  }
  if (command === "mcp" && (sub === "on" || sub === "off")) {
    return (d.changes as McpChange[]).map((c) =>
      c.action === "written" ? `✓ ${c.label}: Continuum added to ${c.file}`
        : c.action === "removed" ? `✓ ${c.label}: Continuum removed from ${c.file}`
          : c.action === "not_found" ? `• ${c.label}: ${c.instructions}`
            : c.action === "error" ? `✗ ${c.label}: ${c.file} — ${c.detail}`
              : `• ${c.label}: no change${c.detail ? ` (${c.detail})` : ""}`).join("\n") +
      (sub === "on" ? "\nRestart the agent to load the server." : "");
  }
  if ((command === "capture" || command === "import") && d && !Array.isArray(d)) {
    if (d.skipped) return `Skipped: ${d.reason}`;
    if (d.uploaded === false) return `Dry run: ${d.conversations ?? d.parts} conversation(s), ${d.messages} messages — nothing uploaded.`;
    if ("imported" in d) return `Captured ${d.imported} of ${d.conversations} conversation(s) (${d.duplicates} duplicates, ${d.failed} failed).`;
  }
  if (command === "login" && d?.logged_in) return `Logged in as ${d.connection.provider} connection. Token saved to ${d.token_file}. Device ${d.device_id}.`;
  if (command === "logout") return d.revoked ? "Logged out. The token was revoked." : "Logged out locally. The token could not be revoked remotely; revoke it in Connections.";
  if (command === "diagnose" || command === "diagnostics") {
    return [
      `Token:       ${d.token_present ? (d.token_valid ? `✓ valid (${d.token_hint})` : `✗ invalid format (${d.token_hint})`) : "✗ not set — run continuum login"}`,
      `Connection:  ${d.connected ? "✓ connected" : `✗ ${d.connection_error || "failed"}`}`,
      `Permissions: ${d.permissions ? Object.entries(d.permissions).filter(([, v]) => v).map(([k]) => k).join(", ") || "none" : "—"}`,
      `Advice:      ${d.advice}`,
    ].join("\n");
  }
  return JSON.stringify(data, null, 2);
}

// ── process entry ────────────────────────────────────────────────────────────
/** Runs a program without a shell; rejects only when it cannot be started. */
function runProgram(command: string, args: string[]): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((done, fail) => {
    execFile(command, args, { timeout: 60000, windowsHide: true }, (error, stdout, stderr) => {
      if (error && (error as NodeJS.ErrnoException).code === "ENOENT") return fail(error);
      const code = error ? (typeof error.code === "number" ? error.code : 1) : 0;
      done({ code, stdout: String(stdout), stderr: String(stderr) });
    });
  });
}
async function openInBrowser(url: string): Promise<boolean> {
  const [cmd, cmdArgs] = process.platform === "win32" ? ["rundll32", ["url.dll,FileProtocolHandler", url]]
    : process.platform === "darwin" ? ["open", [url]] : ["xdg-open", [url]];
  return new Promise((done) => {
    try {
      const child = spawn(cmd, cmdArgs as string[], { stdio: "ignore", detached: true });
      child.on("error", () => done(false));
      child.on("spawn", () => { child.unref(); done(true); });
    } catch { done(false); }
  });
}
async function ask(question: string, showMask = false): Promise<string> {
  process.stderr.write(question);
  const input = process.stdin;
  const muted = new Writable({ write(_chunk, _encoding, done) { done(); } });
  const rl = createInterface({ input, output: muted, terminal: Boolean(input.isTTY), historySize: 0 });
  const abort = new AbortController();
  let displayedLength = 0;
  const reportInput = (_value: string, key?: { name?: string }) => {
    if (key?.name === "return" || key?.name === "enter") return;
    const length = rl.line.length;
    if (length === displayedLength) return;
    displayedLength = length;
    cursorTo(process.stderr, 0);
    clearLine(process.stderr, 0);
    const feedback = length ? `${"*".repeat(Math.min(8, length))} (${length} entered)` : "";
    process.stderr.write(question + feedback);
  };
  if (showMask && input.isTTY && process.stderr.isTTY) input.on("keypress", reportInput);
  rl.once("SIGINT", () => abort.abort());
  rl.once("close", () => abort.abort());
  try {
    return await rl.question("", { signal: abort.signal });
  } catch (error) {
    if (abort.signal.aborted) throw new Error("Continuum login cancelled.");
    throw error;
  } finally {
    input.off("keypress", reportInput);
    rl.close();
    process.stderr.write("\n");
  }
}

function toContext(context: AgentCall | Partial<CliContext>): CliContext {
  const base: Partial<CliContext> = typeof context === "function" ? { call: context } : context;
  const call = base.call ?? (async () => { throw new Error("Not logged in. Run `continuum login` or set CONTINUUM_TOKEN."); });
  return {
    call,
    home: base.home ?? homedir(),
    installHome: base.installHome ?? base.home ?? homedir(),
    ide: base.ide,
    cwd: base.cwd ?? process.cwd(),
    env: base.env ?? process.env,
    openUrl: base.openUrl ?? openInBrowser,
    prompt: base.prompt ?? ask,
    gatewayFor: base.gatewayFor ?? (() => call),
    log: base.log ?? ((line) => console.error(line)),
    exec: base.exec ?? runProgram,
  };
}

export async function main(argv: string[], env: NodeJS.ProcessEnv = process.env, home = homedir()) {
  const args = [...argv];
  const json = takeFlag(args, "--json");
  const requestedIde = takeOption(args, "--ide");
  const ide = requestedIde === undefined ? undefined : parseIdeProfile(requestedIde);
  const [command, sub] = args;
  const installHome = home;
  if (ide) {
    if (!command || !["login", "logout", "configure-storage", "mcp", "sync", "setup-ide", "diagnose", "diagnostics"].includes(command))
      throw Error("This command does not use an IDE profile");
    if (command === "mcp" && args.some(arg => arg === "--connection" || arg.startsWith("--connection=")))
      throw Error("Choose an IDE profile or a Local connection ID");
    home = ideProfileHome(home, ide);
    env = Object.fromEntries(Object.entries(env).filter(([key]) =>
      !key.startsWith("CONTINUUM_") || key === "CONTINUUM_SYNC_HOOK_ACTIVE" || key === "CONTINUUM_APP_URL"));
  }
  const genv = await gatewayEnv(home, env);
  const bound=ide ? undefined : findProjectConfig(process.cwd())?.config.project;
  if(bound&&UUID.test(bound))genv.CONTINUUM_BOUND_PROJECT=bound;
  const profileGateway = ide ? createIdeProjectGateway(home, installHome, ide, genv) : undefined;
  const selectedEnv = { ...genv };
  if (ide) delete selectedEnv.CONTINUUM_ROUTING_HOME;
  const useBoundGateway = ide && ((command === "sync" && sub !== "bind") || command === "diagnose" ||
    command === "diagnostics" || (command === "mcp" && sub === "serve"));
  const lazyCall: AgentCall = (operation, payload) =>
    (useBoundGateway && profileGateway ? profileGateway : createGateway(selectedEnv))(operation, payload);
  const ctx = toContext({
    call: lazyCall,
    home,
    installHome,
    ide,
    env: command === "login" ? env : genv,
    gatewayFor: (token, apiUrl, storage) => (operation, payload) => {
      if (storage) {
        return createGateway({
          CONTINUUM_TOKEN: token,
          CONTINUUM_SUPABASE_URL: storage.url,
          CONTINUUM_SUPABASE_KEY: storage.key,
        })(operation, payload);
      }
      const destination: NodeJS.ProcessEnv = apiUrl
        ? { CONTINUUM_STORAGE_PROVIDER: "supabase", CONTINUUM_API_URL: apiUrl, CONTINUUM_TOKEN: token }
        : { ...genv, CONTINUUM_TOKEN: token };
      delete destination.CONTINUUM_ROUTING_HOME;
      return createGateway(destination)(operation,payload);
    },
  });
  if (command === "mcp" && (sub === "serve" || sub === undefined)) {
    const connectionRequested = args.includes("--connection");
    const connection = takeOption(args, "--connection");
    if (connectionRequested && !connection) throw Error("Provide a client connection ID");
    if (!connection && !ide && !genv.CONTINUUM_TOKEN) {
      console.error("[continuum] Warning: No token found. Run `continuum login` first or set CONTINUUM_TOKEN. The MCP server will start but all calls will fail until a token is configured.");
    }
    const [{ createMemoryServer }, { StdioServerTransport }] = await Promise.all([
      import("./mcp.ts"), import("@modelcontextprotocol/server/stdio"),
    ]);
    if (!connection) await heartbeat(ctx);
    const target = connection
      ? (await import("./localProjectConnections.ts")).localProjectClientGateway(home, connection)
      : profileGateway ?? createGateway(genv);
    await createMemoryServer(target, Boolean(ide)).connect(new StdioServerTransport());
    return;
  }
  const dryRun = args.includes("--dry-run");
  if (command && !LOCAL_COMMANDS.has(command) && !dryRun && genv.CONTINUUM_TOKEN) await heartbeat(ctx);
  else if (command === "mcp" && sub === "list" && genv.CONTINUUM_TOKEN) await heartbeat(ctx);
  const data = await runCommand(args, ctx);
  console.log(json ? JSON.stringify(data, null, 2) : render(command, sub, data));
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error instanceof Error ? error.message : "Command failed");
    process.exitCode = 1;
  });
}
