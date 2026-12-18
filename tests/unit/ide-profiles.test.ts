import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { expect, it } from "vitest";
import { agentRpc } from "../../server/gateway";
import { readBody } from "../../server/http";
import { readIdeProject, ideProfileHome, type IdeProfile } from "../../server/ideProfiles";
import { CLI_PATH, mcpServerEntry, runCommand } from "../../server/cli";
import { pathToFileURL } from "node:url";
import { createDatabase } from "./pgHarness";

it("registers and removes only the scoped Kiro MCP entry", async () => {
  const home = await mkdtemp(join(tmpdir(), "continuum-kiro-registration-"));
  try {
    const dir = join(home, ".kiro", "settings");
    await mkdir(dir, { recursive: true });
    const file = join(dir, "mcp.json");
    const config = { mcpServers: { "continuum-kiro": { command: "legacy" }, other: { command: "other" } } };
    await writeFile(file, JSON.stringify(config));
    const ctx = { home: ideProfileHome(home, "kiro"), installHome: home, ide: "kiro" as const, env: {} };
    await expect(runCommand(["mcp", "on"], ctx)).resolves.toMatchObject({ changes: [{ action: "written" }] });
    const updated = JSON.parse(await readFile(file, "utf8"));
    expect(updated.mcpServers).toEqual({ ...config.mcpServers, "continuum-project": mcpServerEntry({}, "kiro") });
    await expect(runCommand(["mcp", "on"], ctx)).resolves.toMatchObject({ changes: [{ action: "unchanged" }] });
    await expect(runCommand(["mcp", "off"], ctx)).resolves.toMatchObject({ changes: [{ action: "removed" }] });
    expect(JSON.parse(await readFile(file, "utf8"))).toEqual(config);
    await writeFile(file, JSON.stringify({ mcpServers: { "continuum-project": { command: "owner-managed" } } }));
    await expect(runCommand(["mcp", "on"], ctx)).resolves.toMatchObject({ changes: [{ action: "error" }] });
    expect(JSON.parse(await readFile(file, "utf8")).mcpServers["continuum-project"]).toEqual({ command: "owner-managed" });
  } finally { await rm(home, { recursive: true, force: true }); }
});

it("isolates four IDE logins and binds, including after replacing one running client's project", async () => {
  const home = await mkdtemp(join(tmpdir(), "continuum-ide-test-"));
  const db = await createDatabase();
  const clients: Client[] = [];
  let offline = false;
  const server = createServer(async (request, response) => {
    try {
      if (offline) { response.writeHead(503).end(); return; }
      const op = request.url?.split("/").at(-1);
      const rpc = op && agentRpc(op);
      if (!rpc) throw Error("Unsupported fixture operation");
      const token = request.headers.authorization?.slice(7);
      const args = (await readBody(request)).toString();
      await db.asAgent();
      const result = await db.rpc(rpc, [token, op, args]);
      response.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(result));
    } catch {
      response.writeHead(500, { "Content-Type": "application/json" }).end("{}");
    }
  });
  const nodeArgs = (arguments_: string[]) => ["--input-type=module", "--eval",
    `import { main } from ${JSON.stringify(pathToFileURL(CLI_PATH).href)};
     await main(${JSON.stringify(arguments_)}, process.env, ${JSON.stringify(home)});`];
  const exec = promisify(execFile);
  const cli = async (...arguments_: string[]) => {
    const { stdout } = await exec(process.execPath, nodeArgs([...arguments_, "--json"]), { cwd: home });
    return JSON.parse(stdout);
  };
  const connect = async (ide: IdeProfile) => {
    const client = new Client({ name: ide, version: "1" });
    clients.push(client);
    await client.connect(new StdioClientTransport({
      command: process.execPath, args: nodeArgs(["mcp", "serve", "--ide", ide]), cwd: home, stderr: "pipe",
    }));
    return client;
  };
  try {
    await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
    const api = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
    const { w, p } = await db.workspace();
    const other = await db.workspace();
    const codex = await db.connection(w, "codex", { retrieval: true, writing: true, project_ids: [p] });
    const cursor = await db.connection(w, "cursor", { retrieval: true, writing: true, project_ids: [p] });
    const claude = await db.connection(other.w, "claude", { retrieval: true, project_ids: [other.p] });
    const kiro = await db.connection(other.w, "other", { retrieval: true, project_ids: [other.p] });
    const replacement = await db.connection(other.w, "cursor", { retrieval: true, project_ids: [other.p] });
    await writeFile(join(home, "CONTINUUM.local.md"), `project: ${other.p}\n`);
    const login = (ide: IdeProfile, token: string, project: string) =>
      cli("login", "--ide", ide, "--api", api, "--project", project, "--token", token);
    const bind = (ide: IdeProfile, project: string) => cli("sync", "bind", project, "--ide", ide);
    await login("codex", codex.token, p);
    await expect(login("cursor", codex.token, p)).rejects.toThrow(/already belongs to another IDE/);
    await expect(login("cursor", cursor.token, other.p)).rejects.toThrow(/selected project/);
    await login("cursor", cursor.token, p);
    await login("claude", claude.token, other.p);
    await login("kiro", kiro.token, other.p);
    await bind("codex", p);
    await bind("cursor", p);
    await bind("claude", other.p);
    await bind("kiro", other.p);
    expect(await readFile(join(home, "CONTINUUM.local.md"), "utf8")).toBe(`project: ${other.p}\n`);
    expect(mcpServerEntry({ CONTINUUM_API_URL: api, CONTINUUM_TOKEN: codex.token }, "codex"))
      .toEqual({ command: process.execPath, args: [CLI_PATH, "mcp", "serve", "--ide", "codex"] });
    await mkdir(join(home, ".cursor"));
    const cursorConfig = join(home, ".cursor", "mcp.json");
    await writeFile(cursorConfig, JSON.stringify({ mcpServers: { existing: { command: "unchanged" } } }));
    await expect(cli("mcp", "on", "--ide", "codex", "--agents", "cursor")).rejects.toThrow(/must match/);
    await expect(cli("mcp", "on", "--ide", "cursor")).resolves.toMatchObject({ changes: [{ action: "written" }] });
    expect(JSON.parse(await readFile(cursorConfig, "utf8"))).toEqual({ mcpServers: {
      existing: { command: "unchanged" },
      continuum: mcpServerEntry({}, "cursor"),
    } });
    await cli("setup-ide", "--ide", "kiro", "--approve");
    expect(await readFile(join(home, ".kiro", "steering", "continuum-sync.md"), "utf8")).toContain("--ide kiro");
    await expect(readFile(join(home, "AGENTS.md"), "utf8")).rejects.toThrow(/ENOENT/);

    const writer = await connect("codex");
    const reader = await connect("cursor");
    const third = await connect("claude");
    offline = true;
    const fourth = await connect("kiro");
    expect((await fourth.listTools()).tools.some(tool => tool.name === "get_project_state")).toBe(true);
    expect((await fourth.callTool({ name: "get_project_state", arguments: { project_id: other.p } })).isError).toBe(true);
    offline = false;
    expect((await fourth.callTool({ name: "get_project_state", arguments: { project_id: other.p } })).isError).not.toBe(true);
    const state = (client: Client, project_id: string) =>
      client.callTool({ name: "get_project_state", arguments: { project_id } });
    expect((await state(third, other.p)).isError).not.toBe(true);
    expect((await state(fourth, p)).isError).toBe(true);
    const session_id = randomUUID();
    expect((await writer.callTool({ name: "start_session", arguments: { project_id: p, session_id } })).isError).not.toBe(true);
    expect((await writer.callTool({ name: "publish_progress", arguments: {
      project_id: p, session_id, base_revision: 0, idempotency_key: randomUUID(),
      progress: { summary: "Independent IDE progress fixture" },
    } })).isError).not.toBe(true);
    const update = await reader.callTool({ name: "get_project_updates", arguments: { project_id: p, after_revision: 0 } });
    expect(update.content).toEqual([expect.objectContaining({ text: expect.stringContaining("Independent IDE progress fixture") })]);
    await login("cursor", replacement.token, other.p);
    expect((await state(reader, p)).isError).toBe(true);
    await bind("cursor", other.p);
    expect((await state(reader, p)).isError).toBe(true);
    expect((await state(reader, other.p)).isError).not.toBe(true);
    expect((await state(writer, p)).isError).not.toBe(true);
    expect(await readIdeProject(ideProfileHome(home, "codex"))).toBe(p);
    expect(await readIdeProject(ideProfileHome(home, "cursor"))).toBe(other.p);
  } finally {
    await Promise.all(clients.map(client => client.close()));
    const closed = new Promise<void>(resolve => server.close(() => resolve()));
    server.closeAllConnections();
    await closed;
    await db.pg.close();
    await rm(home, { recursive: true, force: true });
  }
}, 60000);
