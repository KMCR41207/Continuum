import { it, expect } from "vitest";
import { Client } from "@modelcontextprotocol/client";
import { InMemoryTransport } from "@modelcontextprotocol/server";
import { createMemoryServer } from "../../server/mcp";
import { createDatabase } from "./pgHarness";
import { randomUUID } from "node:crypto";
it("a fresh second SDK session reads a first agents checkpoint and publishes a revision back", async () => {
  const db = await createDatabase();
  const clients: Client[] = [];
  const servers: ReturnType<typeof createMemoryServer>[] = [];
  try {
    const { w, p } = await db.workspace();
    const a = await db.connection(w, "codex", {
      retrieval: true,
      writing: true,
      project_ids: [p],
    });
    const b = await db.connection(w, "claude", {
      retrieval: true,
      writing: true,
      project_ids: [p],
    });
    const connect = async (token: string) => {
      const server = createMemoryServer(async (op, args) => {
        await db.asAgent();
        return db.rpc("agent_project_request", [
          token,
          op,
          JSON.stringify(args),
        ]);
      });
      const client = new Client({ name: "sync-integration", version: "1" });
      const [left, right] = InMemoryTransport.createLinkedPair();
      await server.connect(right);
      await client.connect(left);
      clients.push(client);
      servers.push(server);
      return async (name: string, args: any) => {
        const result = await client.callTool({
          name,
          arguments: { project_id: p, ...args },
        });
        expect(result.isError).not.toBe(true);
        return JSON.parse((result.content as any)[0].text).data;
      };
    };
    const one = await connect(a.token);
    const sa = randomUUID();
    await one("start_session", { session_id: sa });
    await one("publish_progress", {
      session_id: sa,
      base_revision: 0,
      idempotency_key: randomUUID(),
      progress: {
        summary: "Controlled fixture validation change",
        changed_files: ["fixture-a.ts"],
      },
    });
    const two = await connect(b.token);
    expect((await two("get_project_state", {})).revision).toBe(1);
    const sb = randomUUID();
    await two("start_session", { session_id: sb });
    await two("publish_progress", {
      session_id: sb,
      base_revision: 1,
      idempotency_key: randomUUID(),
      progress: {
        summary: "Controlled fixture coverage change",
        changed_files: ["fixture-b.test.ts"],
      },
    });
    const result = await one("get_project_updates", { after_revision: 1 });
    expect(result.updates).toHaveLength(1);
    expect(result.updates[0].revision).toBe(2);
    expect((await two("get_project_state", {})).updates).toHaveLength(2);
  } finally {
    await Promise.all(clients.map((c) => c.close()));
    await Promise.all(servers.map((s) => s.close()));
    await db.pg.close();
  }
}, 60000);
