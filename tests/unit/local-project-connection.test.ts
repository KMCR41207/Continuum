import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { expect, it } from "vitest";
import { LocalStorage, localStoragePath } from "../../server/localStorage";
import { readBinding } from "../../server/storageBindings";
import { runCommand } from "../../server/cli";
import { manageLocalProjectClients, manageLocalProjectLink } from "../../server/localProjectConnections";
import { createIdeProjectGateway, ideProfileHome } from "../../server/ideProfiles";

it("binds a Local project to independent IDE profiles with explicit write permission", async () => {
  const home = await mkdtemp(join(tmpdir(), "continuum-local-ide-"));
  const client = new Client({ name: "kiro-runtime-profile-test", version: "1" });
  try {
    const context = { installHome: home, cwd: home, env: {} };
    const { project_id } = await runCommand(["configure-storage", "--provider", "local", "--approve"], { ...context, home }) as { project_id: string };
    const writerHome = ideProfileHome(home, "kiro");
    const readerHome = ideProfileHome(home, "codex");
    const bind = ["sync", "bind", project_id, "--provider", "local", "--approve"];
    await runCommand([...bind, "--write"], { ...context, home: writerHome, ide: "kiro" });
    await runCommand(bind, { ...context, home: readerHome, ide: "codex" });
    const writer = createIdeProjectGateway(writerHome, home, "kiro", {});
    const reader = createIdeProjectGateway(readerHome, home, "codex", {});
    const session_id = randomUUID();
    await expect(reader("start_session", { session_id })).rejects.toThrow(/writing/i);
    await writer("start_session", { session_id });
    const checkpoint = { session_id, idempotency_key: randomUUID(), base_revision: 0, progress: { summary: "Local IDE checkpoint" } };
    expect(await writer("publish_progress", checkpoint)).toMatchObject({ revision: 1, persisted: true });
    expect(await reader("get_project_state")).toMatchObject({ revision: 1, updates: [{ payload: { summary: "Local IDE checkpoint" } }] });
    const entry = pathToFileURL(resolve("server/cli.ts")).href;
    const script = `import { main } from ${JSON.stringify(entry)}; await main(["mcp","serve","--ide","kiro"], {}, ${JSON.stringify(home)});`;
    await client.connect(new StdioClientTransport({
      command: process.execPath,
      args: ["--input-type=module", "--eval", script],
      stderr: "pipe",
    }));
    const connection = await client.callTool({ name: "test_connection", arguments: {} });
    expect(connection.isError).not.toBe(true);
    expect(connection.content).toEqual([expect.objectContaining({ text: expect.stringContaining(project_id) })]);
    const readback = await client.callTool({ name: "get_project_state", arguments: {} });
    expect(readback.isError).not.toBe(true);
    expect(readback.content).toEqual([expect.objectContaining({ text: expect.stringContaining("Local IDE checkpoint") })]);
    await runCommand(bind, { ...context, home: writerHome, ide: "kiro" });
    await expect(writer("start_session", { session_id: randomUUID() })).rejects.toThrow(/writing/i);
    expect(await reader("get_project_state")).toMatchObject({ revision: 1 });
    const oldBinding = readBinding(writerHome, project_id)!;
    await expect(runCommand(["logout"], { ...context, home: writerHome, ide: "kiro" })).resolves.toMatchObject({ revoked: true });
    await expect(writer("get_project_state")).rejects.toThrow(/bind a project/i);
    const database = new LocalStorage(localStoragePath(home));
    try {
      await expect(database.call(oldBinding.token)("get_project_state", { project_id })).rejects.toThrow(/revoked/i);
    } finally { database.close(); }
    expect(await reader("get_project_state")).toMatchObject({ revision: 1 });
    await runCommand([...bind, "--write"], { ...context, home: writerHome, ide: "kiro" });
    expect(readBinding(writerHome, project_id)?.token === oldBinding.token).toBe(false);
    expect(await writer("get_project_state")).toMatchObject({ revision: 1 });
  } finally {
    await client.close();
    await rm(home, { recursive: true, force: true });
  }
});

it("uses a revocable setup link to scope fresh stdio clients, verify progress and deny cross-project reads", async () => {
  const home = await mkdtemp(join(tmpdir(), "continuum-project-link-"));
  const clients: Client[] = [];
  try {
    const context = { home, cwd: home, env: {} };
    const created = await runCommand(["configure-storage", "--provider", "local", "--approve"], context) as { project_id: string; storage_status: string };
    expect(created.storage_status).toBe("readback_verified");
    const project = created.project_id;
    const owner = readBinding(home, project)!;
    const database = new LocalStorage(localStoragePath(home));
    let chatId: string;
    try {
      const chat = await database.call(owner.token)("capture_conversation", {
        project_id: project,
        conversation: { platform: "ChatGPT", title: "Project source", messages: [{ role: "user", content: "Project source text" }] },
      }) as { id: string };
      chatId = chat.id;
    } finally {
      database.close();
    }
    const first = await manageLocalProjectLink(home, project, "create", "http://127.0.0.1:5177");
    expect(first.setup_url).toMatch(/\/connect\/p\/cprj_[a-f0-9]{48}$/);
    expect(first.setup_url).not.toContain(project);
    expect(await manageLocalProjectLink(home, project, "create", "http://127.0.0.1:5177")).toEqual(first);
    const connect = (url: string, client: string, scope: string) => runCommand(
      ["connect", url, "--client", client, "--permission", scope, "--approve"], context,
    ) as Promise<{ connection_id: string; mcp: { args: string[] } }>;
    const writer = await connect(first.setup_url!, "codex", "read-write");
    const next = await manageLocalProjectLink(home, project, "rotate", "http://127.0.0.1:5177");
    await expect(connect(first.setup_url!, "cursor", "read")).rejects.toThrow(/unavailable/);
    const reader = await connect(next.setup_url!, "cursor", "read");
    await manageLocalProjectLink(home, project, "revoke", "http://127.0.0.1:5177");
    await expect(connect(next.setup_url!, "cursor", "read")).rejects.toThrow(/unavailable/);
    expect(JSON.stringify(writer)).not.toMatch(/ctm_[a-f0-9]{64}/);

    const open = async (args: string[]) => {
      const child = new Client({ name: "local-project-connection-fixture", version: "1" });
      clients.push(child);
      const script = `import {main} from ${JSON.stringify(pathToFileURL(resolve("server/cli.ts")).href)};
      await main(${JSON.stringify(args.slice(1))}, {}, ${JSON.stringify(home)});`;
      await child.connect(new StdioClientTransport({ command: process.execPath, args: ["--input-type=module", "--eval", script], stderr: "pipe" }));
      return child;
    };
    const statuses = () => manageLocalProjectClients(home, project) as unknown[];
    expect(statuses()).toEqual(expect.arrayContaining([expect.objectContaining({ id: writer.connection_id, state: "awaiting_client_read" })]));
    const publisher = await open(writer.mcp.args);
    expect((await publisher.callTool({ name: "get_project_state", arguments: { project_id: randomUUID() } })).isError).toBe(true);
    const note = await publisher.callTool({ name: "save_project_note", arguments: { project_id: project, content: "Project proposal" } });
    expect(note.isError).not.toBe(true);
    const firstRead = await publisher.callTool({ name: "get_project_state", arguments: { project_id: project } });
    expect(firstRead.isError, JSON.stringify(firstRead.content)).not.toBe(true);
    const session_id = randomUUID(), idempotency_key = randomUUID();
    expect((await publisher.callTool({ name: "start_session", arguments: { project_id: project, session_id } })).isError).not.toBe(true);
    const args = { project_id: project, session_id, idempotency_key, base_revision: 0, progress: { summary: "Local connection readback" } };
    const ack = await publisher.callTool({ name: "publish_progress", arguments: args });
    expect(ack.isError).not.toBe(true);
    function progressAck(result: typeof ack) {
      const block = result.content[0];
      if (block.type !== "text") throw new Error("Expected a text acknowledgement");
      return JSON.parse(block.text).data;
    }
    const published = progressAck(ack);
    expect(published).toMatchObject({ persisted: true, revision: 1, conflict: false });
    const retry = await publisher.callTool({ name: "publish_progress", arguments: args });
    expect(retry.isError).not.toBe(true);
    expect(progressAck(retry)).toMatchObject({ persisted: true, revision: 1, duplicate: true, id: published.id });
    const final = await publisher.callTool({ name: "end_session", arguments: {
      ...args, idempotency_key: randomUUID(), base_revision: 1, status: "completed",
      progress: { summary: "Local final checkpoint" },
    } });
    expect(final.isError).not.toBe(true);
    const ended = progressAck(final);
    expect(ended).toMatchObject({ persisted: true, revision: 2, conflict: false });
    expect((await publisher.callTool({ name: "capture_conversation", arguments: { project_id: project, conversation: { platform: "ChatGPT", title: "Unauthorized capture", messages: [{ role: "user", content: "Not authorized" }] } } })).isError).toBe(true);
    await publisher.close();

    const consumer = await open(reader.mcp.args);
    expect((await consumer.callTool({ name: "start_session", arguments: { project_id: project, session_id: randomUUID() } })).isError).toBe(true);
    const chat = await consumer.callTool({ name: "get_conversation", arguments: { project_id: project, id: chatId } });
    expect(chat.isError).not.toBe(true);
    expect(progressAck(chat)).toMatchObject({ id: chatId, messages: [{ role: "user", content: "Project source text" }] });
    const contextRead = await consumer.callTool({ name: "get_project_context", arguments: { project_id: project } });
    expect(progressAck(contextRead)).toMatchObject({ memories: [], conversations: [{ id: chatId, platform: "ChatGPT" }] });
    expect((await consumer.callTool({ name: "save_project_note", arguments: { project_id: project, content: "Unauthorized change" } })).isError).toBe(true);
    const state = await consumer.callTool({ name: "get_project_state", arguments: { project_id: project } });
    expect(state.isError).not.toBe(true);
    expect(progressAck(state)).toMatchObject({ revision: 2, updates: [
      { id: published.id, revision: 1, payload: { summary: "Local connection readback" } },
      { id: ended.id, revision: 2, payload: { summary: "Local final checkpoint" } },
    ] });
    const incremental = await consumer.callTool({ name: "get_project_updates", arguments: {
      project_id: project, after_revision: 1,
    } });
    expect(incremental.isError).not.toBe(true);
    expect(progressAck(incremental)).toMatchObject({ next_revision: 2, updates: [{ id: ended.id, revision: 2 }] });
    expect(statuses()).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: writer.connection_id, state: "read_write_verified" }),
      expect.objectContaining({ id: reader.connection_id, state: "read_verified" }),
    ]));
    manageLocalProjectClients(home, project, reader.connection_id);
    expect((await consumer.callTool({ name: "get_project_state", arguments: { project_id: project } })).isError).toBe(true);
  } finally {
    await Promise.all(clients.map(client => client.close()));
    await rm(home, { recursive: true, force: true });
  }
}, 30000);
