import { it, expect } from "vitest";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { InMemoryTransport } from "@modelcontextprotocol/server";
import { createMemoryServer } from "../../server/mcp";
import { createMcpHttpServer } from "../../server/http";
import { AgentError, agentRpc } from "../../server/gateway";
import { createDatabase, users } from "./pgHarness";
import { randomUUID } from "node:crypto";
it.each(["in-memory", "HTTP"] as const)("independent %s MCP connections exchange persisted checkpoints", async (transport) => {
  const db = await createDatabase();
  const clients: Client[] = [];
  const servers: ReturnType<typeof createMemoryServer>[] = [];
  async function gateway(token: string, op: string, args: Record<string, unknown> = {}) {
    await db.asAgent();
    const result = await db.rpc<any>(agentRpc(op)!, [token, op, JSON.stringify(args)]);
    if (result?.error) throw Error(result.error);
    return result;
  }
  const http = transport === "HTTP" ? createMcpHttpServer({
    gateway: token => (op, args) => gateway(token, op, args),
  }) : null;
  try {
    if (http) await new Promise<void>(resolve => http.listen(0, "127.0.0.1", resolve));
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
      const client = new Client({ name: "sync-integration", version: "1" });
      clients.push(client);
      if (http) {
        const address = http.address() as { port: number };
        await client.connect(new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${address.port}/mcp`), {
          requestInit: { headers: { Authorization: `Bearer ${token}` } },
        }));
      } else {
        const server = createMemoryServer((op, args) => gateway(token, op, args));
        const [left, right] = InMemoryTransport.createLinkedPair();
        await server.connect(right);
        servers.push(server);
        await client.connect(left);
      }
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
    expect(await two("end_session", {
      session_id: sb, base_revision: 2, idempotency_key: randomUUID(), status: "completed",
      progress: { summary: "Finished fixture" },
    })).toMatchObject({ persisted: true, revision: 3 });
    expect((await one("get_project_updates", { after_revision: 2 })).updates).toHaveLength(1);
  } finally {
    await Promise.all(clients.map((c) => c.close()));
    await Promise.all(servers.map((s) => s.close()));
    if (http) {
      const close = new Promise<void>(resolve => http.close(() => resolve()));
      http.closeAllConnections();
      await close;
    }
    await db.pg.close();
  }
}, 60000);

it("authorizes a dedicated bearer credential on the project HTTPS-compatible path", async () => {
  const db = await createDatabase();
  const server = createMcpHttpServer({
    projectLinks: true,
    gateway: token => async (op, args = {}) => {
      await db.asAgent();
      const result = await db.rpc<any>(agentRpc(op)!, [token, op, JSON.stringify(args)]);
      if (result?.error) throw new AgentError(result.error, result.code);
      return result;
    },
  });
  const client = new Client({name:"remote-project-review", version:"1"});
  try {
    const { w, p } = await db.workspace();
    const other = (await db.workspace()).p;
    const writer = await db.connection(w,"claude",{retrieval:true, writing:true, project_ids:[p]});
    const broad = await db.connection(w,"claude",{retrieval:true, writing:true, global_access:true, project_ids:[p]});
    await new Promise<void>(resolve => server.listen(0,"127.0.0.1",resolve));
    const base = `http://127.0.0.1:${(server.address() as {port:number}).port}/mcp/projects/`;
    const target = new URL(base + p);
    expect((await fetch(target,{method:"POST"})).status).toBe(401);
    expect((await fetch(target,{method:"POST",headers:{Authorization:`Bearer ${broad.token}`}})).status).toBe(403);
    expect((await fetch(base + other,{method:"POST",headers:{Authorization:`Bearer ${writer.token}`}})).status).toBe(403);
    await client.connect(new StreamableHTTPClientTransport(target,{requestInit:{headers:{Authorization:`Bearer ${writer.token}`}}}));
    const names = (await client.listTools()).tools.map(tool => tool.name);
    expect(names).toContain("get_conversation");
    expect(names).not.toContain("capture_conversation");
    expect(names).not.toContain("create_link");
    expect((await client.callTool({name:"get_project_state",arguments:{project_id:other}})).isError).toBe(true);
    const session_id = randomUUID();
    const start = await client.callTool({name:"start_session",arguments:{project_id:p,session_id}});
    expect(start.isError).not.toBe(true);
    const published = await client.callTool({name:"publish_progress",arguments:{
      project_id:p, session_id, base_revision:0, idempotency_key:randomUUID(),
      progress:{summary:"Remote project authentication review"},
    }});
    expect(published.isError).not.toBe(true);
    const read = await client.callTool({name:"get_project_updates",arguments:{project_id:p,after_revision:0}});
    expect(read.isError).not.toBe(true);
    const body = (read.content as {type:string;text:string}[])[0].text;
    expect(JSON.parse(body).data.updates).toEqual([expect.objectContaining({revision:1})]);
    await db.as(users.owner);
    await db.rpc("configure_connection", [w, writer.id, "claude", "Claude web review", "{}", false, true]);
    expect((await fetch(target,{method:"POST",headers:{Authorization:`Bearer ${writer.token}`}})).status).toBe(401);
  } finally {
    await client.close();
    const close = new Promise<void>(resolve => server.close(() => resolve()));
    server.closeAllConnections();
    await close;
    await db.pg.close();
  }
}, 30000);
