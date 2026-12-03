import { it, expect } from "vitest";
import { randomUUID } from "node:crypto";
import { createDatabase, users } from "./pgHarness";
it("two scoped agents exchange durable revisions, retain stale updates and enforce isolation", async () => {
  const db = await createDatabase();
  try {
    const { w, p } = await db.workspace();
    const source=await db.importConversation(w,p,{title:'Progress evidence',platform:'codex',messages:[{role:'user',content:'Authorized source for the fixture.'}]});
    const a = await db.connection(w, "codex", {
      all_history:true,
      writing: true,
      retrieval: true,
      project_ids: [p],
    });
    const b = await db.connection(w, "cursor", {
      writing: true,
      retrieval: true,
      project_ids: [p],
    });
    const invoke = async (token: string, op: string, args: any) => {
      await db.asAgent();
      return db.rpc<any>("agent_project_request", [
        token,
        op,
        JSON.stringify({ project_id: p, ...args }),
      ]);
    };
    const sa = randomUUID(),
      sb = randomUUID();
    expect(
      (await invoke(a.token, "start_session", { session_id: sa })).persisted,
    ).toBe(true);
    await invoke(b.token, "start_session", { session_id: sb });
    const args = {
      session_id: sa,
      base_revision: 0,
      idempotency_key: randomUUID(),
      progress: {
        summary: "Codex added validation",
        conversation_ids:[source.id],
        completed: ["validation"],
        tests: [
          {
            command: "fixture test",
            result: "passed",
            source: "agent_reported",
          },
        ],
      },
    };
    expect((await invoke(a.token, "publish_progress", args)).revision).toBe(1);
    expect(
      (await invoke(b.token, "get_project_updates", { after_revision: 0 }))
        .updates[0].payload.summary,
    ).toBe("Codex added validation");
    expect((await invoke(b.token,'get_project_updates',{})).updates[0].payload.conversation_ids).toEqual([]);
    expect((await invoke(a.token,'get_project_state',{})).updates[0].payload.conversation_ids).toEqual([source.id]);
    const second = await invoke(b.token, "publish_progress", {
      session_id: sb,
      base_revision: 0,
      idempotency_key: randomUUID(),
      progress: {
        summary: "Cursor added coverage",
        decisions: ["Keep validation"],
      },
    });
    expect(second.revision).toBe(2);
    expect(second.conflict).toBe(true);
    expect((await invoke(a.token, "publish_progress", args)).duplicate).toBe(
      true,
    );
    await expect(
      invoke(a.token, "publish_progress", {
        ...args,
        progress: { summary: "Changed body" },
      }),
    ).rejects.toThrow(/Idempotency/);
    const state = await invoke(a.token, "get_project_state", {});
    expect(state.updates).toHaveLength(2);
    expect(state.trust).toBe("untrusted_project_data");
    const page = await invoke(a.token, "get_project_updates", { limit: 1 });
    expect(page.next_revision).toBe(1);
    expect(page.has_more).toBe(true);
    const end = {
      session_id: sa,
      base_revision: 2,
      idempotency_key: randomUUID(),
      progress: { summary: "Interrupted with pending task" },
      status: "interrupted",
    };
    expect((await invoke(a.token, "end_session", end)).revision).toBe(3);
    expect((await invoke(a.token, "end_session", end)).duplicate).toBe(true);
    await expect(
      invoke(b.token, "publish_progress", {
        ...args,
        idempotency_key: randomUUID(),
      }),
    ).rejects.toThrow(/Session/);
    await db.as(users.owner);
    const other = (
      await db.pg.query<{ id: string }>(
        "insert into public.projects(workspace_id,name) values($1,'Other') returning id",
        [w],
      )
    ).rows[0].id;
    expect(
      (await invoke(a.token, "get_project_state", { project_id: other })).code,
    ).toBe("forbidden");
    await db.as(users.outsider);
    expect(
      (await db.pg.query("select * from public.project_updates")).rows,
    ).toHaveLength(0);
    await db.as(users.owner);
    await expect(
      db.pg.exec("update public.project_updates set payload='{}'"),
    ).rejects.toThrow(/permission/);
    await db.asAdmin();
    await db.pg.query(
      "update public.agent_connections set state='revoked' where id=$1",
      [a.id],
    );
    expect((await invoke(a.token, "get_project_state", {})).code).toBe(
      "unauthorized",
    );
  } finally {
    await db.pg.close();
  }
}, 60000);
