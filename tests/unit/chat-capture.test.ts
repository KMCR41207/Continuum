import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDatabase, users, type Database } from "./pgHarness";

let db: Database;
let w: string;
let p: string;
let atlas: string;
let ext: { id: string; token: string };
const capture = async (token: string, conversation: Record<string, unknown>, project_id: string | null = null) => {
  await db.asAgent();
  return db.rpc("agent_request", [token, "capture_conversation", JSON.stringify({ project_id, conversation })]);
};
const chat = (url: string, title: string, messages: [string, string][], extra: Record<string, unknown> = {}) => ({
  title, platform: "chatgpt", metadata: { url, captured_at: new Date().toISOString(), ...extra },
  messages: messages.map(([role, content]) => ({ role, content })),
});
const rows = async (url: string) => {
  await db.asAdmin();
  return (await db.pg.query<{ id: string; title: string; message_count: number; project_id: string | null }>(
    "select id,title,message_count,project_id from public.conversations where source_metadata->>'url'=$1", [url])).rows;
};

beforeAll(async () => {
  db = await createDatabase();
  ({ w, p } = await db.workspace("Auto capture"));
  await db.asAdmin();
  atlas = (await db.pg.query<{ id: string }>("insert into public.projects(workspace_id,name) values($1,'Atlas Launch!') returning id", [w])).rows[0].id;
  // The browser extension captures several providers, so it uses an "other" connection.
  ext = await db.connection(w, "other", { capture: true, global_access: true, project_ids: [p, atlas] });
}, 60000);
afterAll(async () => { await db?.pg.close(); });

describe("automatic capture keeps one conversation per chat", () => {
  const url = "https://chatgpt.com/c/chat-one";
  it("creates the conversation on the first capture", async () => {
    const first = await capture(ext.token, chat(url, "ChatGPT", [["user", "We decided to use Postgres."]]));
    expect(first).toMatchObject({ duplicate: false, proposals: 1 });
    expect(await rows(url)).toMatchObject([{ title: "ChatGPT", message_count: 1 }]);
  });

  it("appends new messages and renames instead of creating duplicates", async () => {
    const again = await capture(ext.token, chat(url, "Database choice", [
      ["user", "We decided to use Postgres."], ["assistant", "Good choice."], ["user", "I prefer short answers from now on."],
    ]));
    expect(again).toMatchObject({ duplicate: false, appended: 2, replaced: 0, proposals: 1 });
    const [row] = await rows(url);
    expect(await rows(url)).toHaveLength(1);
    expect(row).toMatchObject({ title: "Database choice", message_count: 3 });
    const messages = (await db.pg.query<{ position: number; content: string }>("select position,content from public.messages where conversation_id=$1 order by position", [row.id])).rows;
    expect(messages.map((m) => m.content)).toEqual(["We decided to use Postgres.", "Good choice.", "I prefer short answers from now on."]);
  });

  it("an unchanged capture is a no-op", async () => {
    const same = await capture(ext.token, chat(url, "Database choice", [
      ["user", "We decided to use Postgres."], ["assistant", "Good choice."], ["user", "I prefer short answers from now on."],
    ]));
    expect(same).toMatchObject({ duplicate: true, appended: 0 });
  });

  it("an edited message replaces everything after it and drops its unreviewed proposals", async () => {
    const edited = await capture(ext.token, chat(url, "Database choice", [
      ["user", "We decided to use Postgres."], ["assistant", "Good choice."], ["user", "Actually, list the trade-offs."],
    ]));
    expect(edited).toMatchObject({ appended: 1, replaced: 1, proposals: 0 });
    await db.asAdmin();
    expect((await db.pg.query("select 1 from public.memories where content='I prefer short answers from now on.'")).rows).toEqual([]);
    expect((await rows(url))[0].message_count).toBe(3);
  });

  it("a delayed older snapshot never truncates a chat that has grown", async () => {
    const stale = await capture(ext.token, chat(url, "Database choice", [["user", "We decided to use Postgres."]]));
    expect(stale).toMatchObject({ duplicate: true, stale: true });
    expect((await rows(url))[0].message_count).toBe(3);
  });

  it("different chats stay separate conversations", async () => {
    await capture(ext.token, chat("https://chatgpt.com/c/chat-two", "Another chat", [["user", "Hello there friend"]]));
    expect(await rows("https://chatgpt.com/c/chat-two")).toHaveLength(1);
    expect(await rows(url)).toHaveLength(1);
  });
});

describe("LLM extraction follows a growing chat", () => {
  it("re-queues extraction when a chat grows, not on status-only updates, and never un-pauses", async () => {
    await db.as(users.owner);
    await db.rpc("configure_llm_extraction", [w, true]);
    const url = "https://chatgpt.com/c/extract-me";
    await capture(ext.token, chat(url, "Extraction", [["user", "We decided to ship weekly."]]));
    const job = async () => {
      await db.asAdmin();
      return (await db.pg.query<{ id: string; status: string; available_at: Date }>(
        "select j.id,j.status,j.available_at from public.sync_jobs j join public.conversations v on v.id=(j.payload->>'conversation_id')::uuid where j.kind='extraction' and v.source_metadata->>'url'=$1", [url])).rows;
    };
    expect(await job()).toHaveLength(1);
    const [first] = await job();
    // The worker finishes the first run.
    await db.asAdmin();
    await db.pg.query("update public.sync_jobs set status='succeeded' where id=$1", [first.id]);
    // A status-only update (as complete_extraction_job makes) does not re-queue.
    await db.pg.query("update public.conversations set processing_status='complete' where source_metadata->>'url'=$1", [url]);
    expect((await job())[0].status).toBe("succeeded");
    // The chat grows: the same job is re-queued with a short delay.
    await capture(ext.token, chat(url, "Extraction", [["user", "We decided to ship weekly."], ["assistant", "Noted."]]));
    const [requeued] = await job();
    expect(await job()).toHaveLength(1);
    expect(requeued.status).toBe("queued");
    expect(requeued.available_at.getTime()).toBeGreaterThan(Date.now() + 60_000);
    // A job the owner paused stays paused.
    await db.asAdmin();
    await db.pg.query("update public.sync_jobs set status='paused' where id=$1", [first.id]);
    await capture(ext.token, chat(url, "Extraction", [["user", "We decided to ship weekly."], ["assistant", "Noted."], ["user", "Thanks"]]));
    expect((await job())[0].status).toBe("paused");
    await db.as(users.owner);
    await db.rpc("configure_llm_extraction", [w, false]);
  });
});

describe("project routing and permissions", () => {
  it("routes a chat to the Continuum project matching the provider project name", async () => {
    const url = "https://chatgpt.com/g/g-p-abc123-atlas-launch/c/chat-three";
    await capture(ext.token, chat(url, "Launch plan", [["user", "Plan the launch."]], { provider_project: "atlas-launch" }));
    expect((await rows(url))[0].project_id).toBe(atlas);
    // Later captures stay in that project.
    await capture(ext.token, chat(url, "Launch plan", [["user", "Plan the launch."], ["assistant", "Here it is."]], { provider_project: "atlas-launch" }));
    expect(await rows(url)).toMatchObject([{ project_id: atlas, message_count: 2 }]);
  });

  it("an explicit project wins; unknown or out-of-scope project names fall back", async () => {
    const explicit = "https://chatgpt.com/c/explicit";
    await capture(ext.token, chat(explicit, "Explicit", [["user", "Explicit project chat"]], { provider_project: "Atlas Launch" }), p);
    expect((await rows(explicit))[0].project_id).toBe(p);
    const unknown = "https://chatgpt.com/c/unknown-project";
    await capture(ext.token, chat(unknown, "Unknown", [["user", "No such project here"]], { provider_project: "Nope" }));
    expect((await rows(unknown))[0].project_id).toBeNull();
    const narrow = await db.connection(w, "other", { capture: true, project_ids: [p] });
    expect((await capture(narrow.token, chat("https://chatgpt.com/c/narrow", "Narrow", [["user", "Scope test chat"]], { provider_project: "Atlas Launch" }))).code).toBe("forbidden");
  });

  it("paused, capture-less, wrong-platform and revoked tokens cannot append", async () => {
    const url = "https://chatgpt.com/c/chat-one";
    const before = (await rows(url))[0].message_count;
    const paused = await db.connection(w, "other", { capture: true, capture_paused: true, global_access: true });
    const noCapture = await db.connection(w, "other", { retrieval: true, global_access: true });
    const claudeOnly = await db.connection(w, "claude", { capture: true, global_access: true });
    const more = chat(url, "Database choice", [["user", "We decided to use Postgres."], ["assistant", "Good choice."], ["user", "Actually, list the trade-offs."], ["assistant", "Sure."]]);
    for (const token of [paused.token, noCapture.token]) expect((await capture(token, more)).code).toBe("forbidden");
    // A Claude-only token cannot capture ChatGPT chats (existing rule: invalid source platform).
    expect((await capture(claudeOnly.token, more)).code).toBe("invalid_request");
    expect((await capture("ctm_" + "0".repeat(64), more)).code).toBe("unauthorized");
    expect((await rows(url))[0].message_count).toBe(before);
  });

  it("a chat captured into a project the token cannot reach is not appended", async () => {
    const url = "https://chatgpt.com/c/private-atlas";
    await capture(ext.token, chat(url, "Private", [["user", "Atlas only chat"]]), atlas);
    const other = await db.connection(w, "other", { capture: true, project_ids: [p] });
    expect((await capture(other.token, chat(url, "Private", [["user", "Atlas only chat"], ["assistant", "ok"]]), p)).code).toBe("forbidden");
    expect((await rows(url))[0].message_count).toBe(1);
  });

  it("the owner sees every captured chat in the dashboard tables", async () => {
    await db.as(users.owner);
    const titles = (await db.pg.query<{ title: string }>("select title from public.conversations where workspace_id=$1 and source_metadata ? 'url' order by title", [w])).rows.map((r) => r.title);
    expect(titles).toEqual(expect.arrayContaining(["Database choice", "Another chat", "Launch plan"]));
  });
});
