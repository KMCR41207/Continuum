import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { expect, it } from "vitest";
import { runCommand } from "../../server/cli";
import { manageLocalProjectClients, manageLocalProjectLink } from "../../server/localProjectConnections";

it("uses a revocable setup link to scope fresh stdio clients, verify progress and deny cross-project reads", async () => {
  const home = await mkdtemp(join(tmpdir(), "continuum-project-link-"));
  const clients: Client[] = [];
  try {
    const context = { home, cwd: home, env: {} };
    const created = await runCommand(["configure-storage", "--provider", "local", "--approve"], context) as { project_id: string; storage_status: string };
    expect(created.storage_status).toBe("readback_verified");
    const project = created.project_id;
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
    await publisher.close();

    const consumer = await open(reader.mcp.args);
    expect((await consumer.callTool({ name: "start_session", arguments: { project_id: project, session_id: randomUUID() } })).isError).toBe(true);
    const state = await consumer.callTool({ name: "get_project_state", arguments: { project_id: project } });
    expect(state.isError).not.toBe(true);
    expect(JSON.stringify(state.content)).toContain("Local connection readback");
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
