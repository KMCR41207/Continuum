import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDatabase, users, type Database } from "./pgHarness";

let db: Database;
let w: string;
let p: string;
const agentRequest = async (token: string, operation: string, args: Record<string, unknown> = {}) => {
  await db.asAgent();
  return db.rpc("agent_request", [token, operation, JSON.stringify(args)]);
};
const workspaceRequest = async (token: string, operation: string, args: Record<string, unknown> = {}) => {
  await db.asAgent();
  return db.rpc("agent_workspace_request", [token, operation, JSON.stringify(args)]);
};
/** Imports a conversation and backdates it. */
async function conversation(title: string, daysAgo: number) {
  const { id } = await db.importConversation(w, p, { title, platform: "claude", messages: [{ role: "user", content: `${title} body text` }] });
  await db.asAdmin();
  await db.pg.query("update public.conversations set created_at=now()-make_interval(days=>$2) where id=$1", [id, daysAgo]);
  return id;
}

beforeAll(async () => {
  db = await createDatabase();
  ({ w, p } = await db.workspace("Feature tests"));
}, 60000);
afterAll(async () => { await db?.pg.close(); });

describe("history scope (history_days)", () => {
  let recent: string;
  let old: string;
  beforeAll(async () => {
    recent = await conversation("Recent planning", 2);
    old = await conversation("Old planning", 30);
  });

  it("history_days=7 hides a 30-day-old conversation; null shows it", async () => {
    const week = await db.connection(w, "claude", { retrieval: true, project_ids: [p], all_history: true, history_days: 7 });
    const all = await db.connection(w, "codex", { retrieval: true, project_ids: [p], all_history: true, history_days: null });
    const titles = async (token: string) => (await agentRequest(token, "search_conversations", { project_id: p })).map((c: { id: string }) => c.id);
    expect(await titles(week.token)).toContain(recent);
    expect(await titles(week.token)).not.toContain(old);
    expect(await titles(all.token)).toEqual(expect.arrayContaining([recent, old]));
    expect(await agentRequest(week.token, "get_conversation", { id: old, project_id: p })).toEqual([]);

    await db.asAdmin();
    const stored = await db.pg.query<{ history_days: number | null }>("select history_days from public.agent_connections where id in ($1,$2) order by provider", [week.id, all.id]);
    expect(stored.rows.map((r) => r.history_days)).toEqual([7, null]);
  });

  it("also limits explicitly selected conversations and the memories sourced from them", async () => {
    const c = await db.connection(w, "cursor", { retrieval: true, project_ids: [p], conversation_ids: [old], history_days: 7 });
    await db.asAdmin();
    await db.pg.query("insert into public.memories(workspace_id,project_id,content,category,confidence,status) values($1,$2,'Old memory content','Facts',0.9,'active')", [w, p]);
    const memory = (await db.pg.query<{ id: string }>("select id from public.memories where content='Old memory content'")).rows[0].id;
    const message = (await db.pg.query<{ id: string }>("select id from public.messages where conversation_id=$1", [old])).rows[0].id;
    await db.pg.query("insert into public.memory_sources(workspace_id,memory_id,conversation_id,message_id,evidence) values($1,$2,$3,$4,'x')", [w, memory, old, message]);
    expect(await agentRequest(c.token, "search_conversations", { project_id: p })).toEqual([]);
    expect((await agentRequest(c.token, "search_memory", { query: "Old memory", project_id: p })).map((m: { id: string }) => m.id)).not.toContain(memory);
    // Widening the window restores access.
    await db.as(users.owner);
    await db.rpc("configure_connection", [w, c.id, "cursor", "cursor", JSON.stringify({ retrieval: true, project_ids: [p], conversation_ids: [old] }), false, false]);
    expect((await agentRequest(c.token, "search_memory", { query: "Old memory", project_id: p })).map((m: { id: string }) => m.id)).toContain(memory);
  });

  it("validates history_days", async () => {
    await db.as(users.owner);
    for (const bad of [0, 4000, "7", 2.5, true])
      await expect(db.rpc("configure_connection", [w, null, "other", "Bad", JSON.stringify({ history_days: bad }), false, false])).rejects.toThrow(/Invalid permission|between 1 and 3650/);
    await db.as(users.member);
    await expect(db.rpc("configure_connection", [w, null, "other", "Member", JSON.stringify({ history_days: 7 }), false, false])).rejects.toThrow(/owner required/);
  });
});

describe("file capture (messages.attachments)", () => {
  it("stores sanitized attachments from message.attachments or message.metadata.attachments", async () => {
    const { id } = await db.importConversation(w, p, {
      title: "Files", platform: "claude", messages: [
        { role: "user", content: "See the files", attachments: [
          { type: "image", name: "chart.png", url: "https://cdn.example.com/chart.png" },
          { type: "exe", name: "", url: "javascript:alert(1)" },
        ] },
        { role: "assistant", content: "Noted", metadata: { attachments: [{ type: "file", name: "notes.pdf", url: "https://e.com/n.pdf" }] } },
        { role: "user", content: "No files here" },
      ],
    });
    await db.asAdmin();
    const rows = (await db.pg.query<{ attachments: unknown[] }>("select attachments from public.messages where conversation_id=$1 order by position", [id])).rows;
    expect(rows.map((r) => r.attachments)).toEqual([
      [{ type: "image", name: "chart.png", url: "https://cdn.example.com/chart.png" }, { type: "file", name: "attachment", url: "" }],
      [{ type: "file", name: "notes.pdf", url: "https://e.com/n.pdf" }],
      [],
    ]);
    const reader = await db.connection(w, "claude", { retrieval: true, project_ids: [p], all_history: true });
    const [read] = await agentRequest(reader.token, "get_conversation", { id, project_id: p });
    expect(read.messages[0].attachments[0].name).toBe("chart.png");
  });

  it("agents capture attachments through capture_conversation", async () => {
    const capturer = await db.connection(w, "chatgpt", { capture: true, project_ids: [p] });
    const result = await agentRequest(capturer.token, "capture_conversation", { project_id: p, conversation: {
      title: "Captured", platform: "chatgpt", messages: [{ role: "user", content: "Image upload test", attachments: [{ type: "image", name: "a.png", url: "https://x.example/a.png" }] }],
    } });
    await db.asAdmin();
    const row = (await db.pg.query<{ attachments: { name: string }[] }>("select attachments from public.messages where conversation_id=$1", [result.id])).rows[0];
    expect(row.attachments[0].name).toBe("a.png");
  });
});

describe("activity summary", () => {
  it("counts daily lookups and captures, groups by agent and lists recent lookups", async () => {
    const reader = await db.connection(w, "grok", { retrieval: true, project_ids: [p], all_history: true });
    await agentRequest(reader.token, "search_memory", { query: "anything" });
    await agentRequest(reader.token, "list_projects");
    await agentRequest(reader.token, "capture_conversation", {}); // fails: no capture permission
    await db.as(users.member);
    const summary = await db.rpc("get_activity_summary", [w, 30]);
    expect(summary.daily_counts).toHaveLength(30);
    expect(summary.daily_counts.at(-1)).toMatchObject({ date: new Date().toISOString().slice(0, 10) });
    const today = summary.daily_counts.at(-1);
    expect(today.lookups).toBeGreaterThanOrEqual(2);
    expect(today.captures).toBeGreaterThanOrEqual(1);
    const grok = summary.by_agent.find((a: { connection_id: string }) => a.connection_id === reader.id);
    expect(grok).toMatchObject({ provider: "grok", lookups: 2, captures: 1 });
    expect(summary.recent_lookups[0]).toMatchObject({ provider: expect.any(String), operation: expect.any(String), success: expect.any(Boolean) });
    expect(summary.recent_lookups.length).toBeLessThanOrEqual(20);
    expect(summary.totals.failures).toBeGreaterThanOrEqual(1);
  });

  it("ignores events outside the range and rejects outsiders and bad ranges", async () => {
    await db.asAdmin();
    const connection = (await db.pg.query<{ id: string }>("select id from public.agent_connections where workspace_id=$1 limit 1", [w])).rows[0].id;
    await db.pg.query("insert into public.connection_events(workspace_id,connection_id,operation,success,created_at) values($1,$2,'search_memory',true,now()-interval '45 days')", [w, connection]);
    await db.as(users.owner);
    const thirty = await db.rpc("get_activity_summary", [w, 30]);
    const ninety = await db.rpc("get_activity_summary", [w, 90]);
    expect(ninety.totals.lookups).toBe(thirty.totals.lookups + 1);
    await expect(db.rpc("get_activity_summary", [w, 0])).rejects.toThrow(/between 1 and 365/);
    await db.as(users.outsider);
    await expect(db.rpc("get_activity_summary", [w, 30])).rejects.toThrow(/access denied/);
  });
});

describe("devices", () => {
  it("register, heartbeat, list and revoke from the dashboard", async () => {
    await db.as(users.member);
    const device = await db.rpc<string>("register_device", [w, "Work laptop", "Windows"]);
    const beat = await db.rpc("device_heartbeat", [device]);
    expect(beat.id).toBe(device);
    expect((await db.rpc("list_devices", [w])).map((d: { id: string; platform: string }) => [d.id, d.platform])).toContainEqual([device, "windows"]);
    // Only the registering user can heartbeat it.
    await db.as(users.owner);
    await expect(db.rpc("device_heartbeat", [device])).rejects.toThrow(/not found or revoked/);
    // Non-owners cannot revoke.
    await db.as(users.member);
    await expect(db.rpc("revoke_device", [device, false])).rejects.toThrow(/owner required/);
    await db.as(users.owner);
    await db.rpc("revoke_device", [device, false]);
    expect((await db.rpc("list_devices", [w])).map((d: { id: string }) => d.id)).not.toContain(device);
    await db.as(users.member);
    await expect(db.rpc("device_heartbeat", [device])).rejects.toThrow(/revoked/);
  });

  it("CLI devices register by token; revoking can also revoke the token", async () => {
    const cli = await db.connection(w, "codex", { retrieval: true });
    const { device_id } = await workspaceRequest(cli.token, "register_device", { name: "build-box", platform: "linux" });
    expect((await workspaceRequest(cli.token, "device_heartbeat", { device_id })).device_id).toBe(device_id);
    await db.as(users.owner);
    const listed = (await db.rpc("list_devices", [w])).find((d: { id: string }) => d.id === device_id);
    expect(listed).toMatchObject({ connection_id: cli.id, provider: "codex" });
    await db.rpc("revoke_device", [device_id, true]);
    expect(await workspaceRequest(cli.token, "device_heartbeat", { device_id })).toMatchObject({ code: "unauthorized" });
  });

  it("revoked device heartbeat reports device_revoked while the token stays valid", async () => {
    const cli = await db.connection(w, "codex", { retrieval: true });
    const { device_id } = await workspaceRequest(cli.token, "register_device", { name: "old-pc", platform: "win32" });
    await db.as(users.owner);
    await db.rpc("revoke_device", [device_id, false]);
    expect(await workspaceRequest(cli.token, "device_heartbeat", { device_id })).toMatchObject({ code: "device_revoked" });
    expect((await agentRequest(cli.token, "test_connection")).id).toBe(cli.id);
  });

  it("another connection in the workspace cannot heartbeat a device it did not register", async () => {
    const first = await db.connection(w, "codex", { retrieval: true });
    const second = await db.connection(w, "cursor", { retrieval: true });
    const { device_id } = await workspaceRequest(first.token, "register_device", { name: "isolated-device", platform: "win32" });
    expect(await workspaceRequest(second.token, "device_heartbeat", { device_id })).toMatchObject({ code: "device_revoked" });
    expect((await workspaceRequest(first.token, "device_heartbeat", { device_id })).device_id).toBe(device_id);
  });

  it("outsiders and anonymous callers cannot see devices", async () => {
    await db.as(users.outsider);
    expect((await db.pg.query("select id from public.devices where workspace_id=$1", [w])).rows).toEqual([]);
    await expect(db.rpc("list_devices", [w])).rejects.toThrow(/access denied/);
    await expect(db.rpc("register_device", [w, "x", "y"])).rejects.toThrow(/access denied/);
    await db.asAgent();
    await expect(db.pg.query("select public.register_device($1,'x','y')", [w])).rejects.toThrow(/permission denied/);
  });
});

describe("workspace status for the CLI", () => {
  it("returns plan, usage, agents, queue and connection details", async () => {
    const cli = await db.connection(w, "cursor", { retrieval: true, all_history: true, history_days: 30 });
    const status = await workspaceRequest(cli.token, "workspace_status");
    expect(status).toMatchObject({
      connection: { id: cli.id, provider: "cursor", history_days: 30 },
      workspace: { id: w, name: "Feature tests" },
      plan: { id: "free" },
      usage: { conversations: expect.any(Number), memories: expect.any(Number) },
      pending_jobs: expect.any(Number),
    });
    expect(status.agents.length).toBeGreaterThan(0);
    const connections = await workspaceRequest(cli.token, "list_connections");
    expect(connections.find((c: { id: string; current: boolean }) => c.id === cli.id).current).toBe(true);
    expect(JSON.stringify(connections)).not.toMatch(/token/);
    expect(await workspaceRequest(cli.token, "drop_tables")).toMatchObject({ code: "invalid_request" });
  });
});

describe("hand-off prepare / confirm", () => {
  it("prepares a reviewed package, confirms as owner and records it per conversation", async () => {
    const source = await conversation("Handoff source", 1);
    const claude = await db.connection(w, "claude", { retrieval: true, project_ids: [p], all_history: true });
    await db.as(users.owner);
    const preview = await db.rpc("prepare_handoff", [p, source, claude.id, "Continue this conversation"]);
    expect(preview).toMatchObject({ title: "Handoff source", note: "Continue this conversation", destination_connection_id: claude.id });
    expect(preview.messages).toHaveLength(1);
    // Editors may preview but only the owner confirms (migration 010).
    await db.as(users.member);
    await expect(db.rpc("confirm_handoff", [p, source, claude.id, "Continue this conversation", JSON.stringify(preview)])).rejects.toThrow(/owner required/);
    await db.as(users.owner);
    const id = await db.rpc<string>("confirm_handoff", [p, source, claude.id, "Continue this conversation", JSON.stringify(preview)]);
    const rows = (await db.pg.query<{ id: string; target_provider: string }>("select id,target_provider from public.project_handoffs where conversation_id=$1", [source])).rows;
    expect(rows).toEqual([{ id, target_provider: "claude" }]);
    // A changed package must be previewed again.
    await expect(db.rpc("confirm_handoff", [p, source, claude.id, "Continue this conversation", JSON.stringify({ ...preview, title: "tampered" })])).rejects.toThrow(/preview and confirm again/);
  });

  it("refuses destinations whose history window excludes the conversation", async () => {
    const old = await conversation("Too old to share", 20);
    const narrow = await db.connection(w, "chatgpt", { retrieval: true, project_ids: [p], all_history: true, history_days: 7 });
    await db.as(users.owner);
    await expect(db.rpc("prepare_handoff", [p, old, narrow.id, "Continue this conversation"])).rejects.toThrow(/lacks current project or source history access/);
  });
});
