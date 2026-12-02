import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDatabase, users, type Database } from "./pgHarness";

let db: Database;
let w: string;
let claude: { id: string; token: string };
let codex: { id: string; token: string };
let cursor: { id: string; token: string };
let readOnly: { id: string; token: string };
let foreign: { id: string; token: string };
const full = { retrieval: true, writing: true };

const agent = async (token: string, operation: string, args: Record<string, unknown> = {}) => {
  await db.asAgent();
  return db.rpc("agent_link_request", [token, operation, JSON.stringify(args)]);
};

beforeAll(async () => {
  db = await createDatabase();
  ({ w } = await db.workspace("Relay tests"));
  claude = await db.connection(w, "claude", full);
  codex = await db.connection(w, "codex", full);
  cursor = await db.connection(w, "cursor", full);
  readOnly = await db.connection(w, "other", { retrieval: true });
  await db.as(users.outsider);
  const otherWorkspace = await db.rpc<string>("create_workspace", ["Elsewhere"]);
  foreign = await db.rpc("configure_connection", [otherWorkspace, null, "grok", "Grok", JSON.stringify(full), false, false]);
}, 60000);
afterAll(async () => { await db?.pg.close(); });

describe("create / join / post / read", () => {
  it("relays messages between two agents that joined with a code", async () => {
    const created = await agent(claude.token, "create_link", { name: "Atlas pairing" });
    expect(created.code).toMatch(/^[0-9a-f]{32}$/);
    expect(new Date(created.expires_at).getTime() - Date.now()).toBeLessThan(25 * 3600_000);

    await db.asAdmin();
    const stored = (await db.pg.query<{ code_hash: string }>("select code_hash from public.chat_links where id=$1", [created.link_id])).rows[0];
    expect(stored.code_hash).not.toContain(created.code);

    const joined = await agent(codex.token, "join_link", { code: created.code.toUpperCase() });
    expect(joined).toMatchObject({ link_id: created.link_id, status: "joined" });
    expect(new Date(joined.expires_at).getTime() - Date.now()).toBeGreaterThan(29 * 86400_000);
    expect((await agent(codex.token, "join_link", { code: created.code })).already_member).toBe(true);

    const first = await agent(claude.token, "post_to_link", { link_id: created.link_id, content: "  Please review the schema.  " });
    expect(first.seq).toBeTruthy();
    await agent(codex.token, "post_to_link", { link_id: created.link_id, content: "Reviewed: add an index." });

    const read = await agent(codex.token, "read_link", { link_id: created.link_id });
    expect(read.messages.map((m: { content: string; mine: boolean; from_provider: string }) => [m.content, m.mine, m.from_provider]))
      .toEqual([["Please review the schema.", false, "claude"], ["Reviewed: add an index.", true, "codex"]]);
    const later = await agent(codex.token, "read_link", { link_id: created.link_id, since: read.messages[0].posted_at });
    expect(later.messages).toHaveLength(1);

    const listed = await agent(claude.token, "list_links");
    expect(listed[0]).toMatchObject({ id: created.link_id, members: 2, created_by_me: true });
  });

  it("private links accept two members; approval links wait for the owner", async () => {
    const priv = await agent(claude.token, "create_link", {});
    await agent(codex.token, "join_link", { code: priv.code });
    expect(await agent(cursor.token, "join_link", { code: priv.code })).toMatchObject({ code: "link_unavailable", error: "Link is full" });

    const gated = await agent(claude.token, "create_link", { type: "approval" });
    expect((await agent(cursor.token, "join_link", { code: gated.code })).status).toBe("pending_approval");
    expect((await agent(cursor.token, "read_link", { link_id: gated.link_id })).code).toBe("forbidden");
    await db.as(users.member);
    await expect(db.rpc("approve_link_member", [gated.link_id, cursor.id, true])).rejects.toThrow(/owner required/);
    await db.as(users.owner);
    await db.rpc("approve_link_member", [gated.link_id, cursor.id, true]);
    expect((await agent(cursor.token, "read_link", { link_id: gated.link_id })).messages).toEqual([]);
  });
});

describe("rejections", () => {
  it("rejects expired links, unknown codes and other workspaces", async () => {
    const link = await agent(claude.token, "create_link", {});
    expect((await agent(foreign.token, "join_link", { code: link.code })).error).toBe("Link code is invalid");
    expect((await agent(codex.token, "join_link", { code: "0".repeat(32) })).error).toBe("Link code is invalid");
    await db.asAdmin();
    await db.pg.query("update public.chat_links set expires_at=now()-interval '1 minute' where id=$1", [link.link_id]);
    expect(await agent(codex.token, "join_link", { code: link.code })).toMatchObject({ error: "Link has expired", code: "link_unavailable" });
    expect((await agent(claude.token, "post_to_link", { link_id: link.link_id, content: "late" })).error).toBe("Link has expired");
    expect((await agent(claude.token, "read_link", { link_id: link.link_id })).error).toBe("Link has expired");
  });

  it("denies reads and posts by non-members and joins without writing permission", async () => {
    const link = await agent(claude.token, "create_link", {});
    expect((await agent(cursor.token, "read_link", { link_id: link.link_id })).code).toBe("forbidden");
    expect((await agent(cursor.token, "post_to_link", { link_id: link.link_id, content: "hi" })).code).toBe("forbidden");
    expect((await agent(readOnly.token, "join_link", { code: link.code })).code).toBe("forbidden");
    expect((await agent("ctm_" + "0".repeat(64), "list_links")).code).toBe("unauthorized");
    expect((await agent(claude.token, "post_to_link", { link_id: link.link_id, content: "x".repeat(4001) })).error).toMatch(/4000/);
    expect((await agent(claude.token, "read_link", { link_id: "not-a-uuid" })).code).toBe("invalid_request");
  });

  it("only the creator or the workspace owner can close a link", async () => {
    const link = await agent(claude.token, "create_link", {});
    await agent(codex.token, "join_link", { code: link.code });
    expect((await agent(codex.token, "close_link", { link_id: link.link_id })).code).toBe("forbidden");
    expect((await agent(claude.token, "close_link", { link_id: link.link_id })).status).toBe("closed");
    expect((await agent(codex.token, "post_to_link", { link_id: link.link_id, content: "after close" })).error).toBe("Link is closed");

    const second = await agent(claude.token, "create_link", {});
    await db.as(users.member);
    await expect(db.rpc("owner_close_link", [second.link_id])).rejects.toThrow(/owner required/);
    await db.as(users.owner);
    const rotated = await db.rpc("rotate_link_code", [second.link_id]);
    expect((await agent(codex.token, "join_link", { code: second.code })).error).toBe("Link code is invalid");
    expect((await agent(codex.token, "join_link", { code: rotated.code })).status).toBe("joined");
    await db.as(users.owner);
    await db.rpc("owner_close_link", [second.link_id]);
    await db.asAdmin();
    expect((await db.pg.query<{ status: string }>("select status from public.chat_links where id=$1", [second.link_id])).rows[0].status).toBe("closed");
  });

  it("limits each connection to 120 posts per hour", async () => {
    const link = await agent(claude.token, "create_link", {});
    await db.asAdmin();
    await db.pg.query(
      // Top up to 119 posts in the last hour, counting posts from earlier tests.
      "insert into public.chat_link_messages(workspace_id,link_id,connection_id,content,posted_at) select $1,$2,$3,'filler',now()-interval '5 minutes' from generate_series(1,119-(select count(*) from public.chat_link_messages where connection_id=$3 and posted_at>now()-interval '1 hour')::integer)",
      [w, link.link_id, claude.id],
    );
    expect((await agent(claude.token, "post_to_link", { link_id: link.link_id, content: "number 120" })).seq).toBeTruthy();
    expect(await agent(claude.token, "post_to_link", { link_id: link.link_id, content: "number 121" })).toMatchObject({ code: "rate_limited" });
    await db.asAdmin();
    await db.pg.query("update public.chat_link_messages set posted_at=now()-interval '2 hours' where connection_id=$1", [claude.id]);
    expect((await agent(claude.token, "post_to_link", { link_id: link.link_id, content: "an hour later" })).seq).toBeTruthy();
  });
});

describe("dashboard access", () => {
  it("dashboard RPC matches the app contract and enforces workspace membership", async () => {
    await db.as(users.owner);
    const rows = await db.rpc("list_links", [w]);
    expect(Array.isArray(rows)).toBe(true);
    expect(rows[0]).toMatchObject({ link_type: expect.any(String), state: expect.any(String), connection_name: expect.any(String), member_count: expect.any(Number), post_count: expect.any(Number) });
    expect(JSON.stringify(rows)).not.toContain("code_hash");
    await db.as(users.outsider);
    await expect(db.rpc("list_links", [w])).rejects.toThrow(/access denied/);
    await db.asAgent();
    await expect(db.rpc("list_links", [w])).rejects.toThrow(/permission denied/);
  });
  it("members see their workspace's links but never the code hash; outsiders see nothing", async () => {
    await db.as(users.member);
    expect((await db.pg.query("select id,status from public.chat_links")).rows.length).toBeGreaterThan(0);
    await expect(db.pg.query("select code_hash from public.chat_links")).rejects.toThrow(/permission denied/);
    await db.as(users.outsider);
    expect((await db.pg.query("select id from public.chat_links where workspace_id=$1", [w])).rows).toHaveLength(0);
    expect((await db.pg.query("select id from public.chat_link_messages where workspace_id=$1", [w])).rows).toHaveLength(0);
    await db.asAgent();
    await expect(db.pg.query("select public.create_link($1,$2,'private',null)", [w, claude.id])).rejects.toThrow(/permission denied/);
  });
});
