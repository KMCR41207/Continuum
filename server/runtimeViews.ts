import type { LocalStorage } from "./localStorage.ts";
/** Fixed, project-scoped projections for the existing dashboard, never arbitrary SQL. */
export function runtimeView(
  storage: LocalStorage,
  project: string,
  table: string,
  review: boolean,
) {
  const db = storage.database,
    p = db.prepare("SELECT * FROM projects WHERE id=?").get(project);
  if (!p) throw Error("Project unavailable");
  const projectRow = {
    ...p,
    workspace_id: project,
    description: "",
    instructions: "",
    status: "active",
    created_at: null,
  };
  if (table === "projects") return [projectRow];
  if(table==='runtime_metrics')return [{stored_text_bytes:Number(db.prepare("SELECT coalesce(sum(length(CAST(body AS BLOB))),0) AS bytes FROM records WHERE project_id=? AND deleted=0 AND (kind!='memory' OR ? OR json_extract(body,'$.status')='approved')").get(project,Number(review))!.bytes),connections:Number(db.prepare('SELECT count(*) AS n FROM credentials WHERE project_id=? AND revoked=0').get(project)!.n)}];
  const records = (kind: string) =>
    db
      .prepare(
        "SELECT * FROM records WHERE project_id=? AND kind=? AND deleted=0 ORDER BY updated_at DESC,id",
      )
      .all(project, kind)
      .map((r) => ({
        ...JSON.parse(String(r.body)),
        id: r.id,
        project_id: project,
        workspace_id: project,
        version: r.version,
        created_at: r.created_at,
        updated_at: r.updated_at,
      }));
  if (table === "workspaces")
    return [
      {
        id: project,
        name: p.name,
        owner_id: project,
        preferences: JSON.parse(
          String(
            db
              .prepare(
                "SELECT body FROM records WHERE project_id=? AND kind='preferences' AND deleted=0 LIMIT 1",
              )
              .get(project)?.body ?? "{}",
          ),
        ),
        created_at: null,
      },
    ];
  if (table === "memories")
    return records("memory")
      .filter((m) => review || m.status === "approved")
      .map((m) => ({
        ...m,
        status: m.status === "approved" ? "active" : m.status,
        confidence: m.confidence ?? 0,
        importance: m.importance ?? 0,
        sensitivity: m.sensitivity ?? "normal",
        reason:
          "No extraction confidence supplied; review the original project content",
      }));
  if (table === "conversations")
    return records("conversation").map(({ messages, ...c }) => ({
      ...c,
      message_count: messages.length,
      processing_status: "imported",
      excluded: false,
      source_metadata: c.metadata ?? {},
    }));
  if (table === "messages")
    return records("conversation").flatMap((c) =>
      c.messages.map((m: any, index: number) => ({
        ...m,
        id: `${c.id}:${index}`,
        conversation_id: c.id,
        workspace_id: project,
        position: index,
        source_metadata: m.metadata ?? {},
      })),
    );
  if (table === "project_files")
    return records("file").map(({ base64, ...meta }) => meta);
  if (table === "project_updates" || table === "audit_logs") {
    const updates = db
      .prepare(
        "SELECT * FROM updates WHERE project_id=? ORDER BY revision DESC",
      )
      .all(project)
      .map((u) => ({
        id: u.id,
        project_id: project,
        workspace_id: project,
        revision: u.revision,
        base_revision: u.base_revision,
        payload: JSON.parse(String(u.payload)),
        conflict: Boolean(u.conflict),
        created_at: u.created_at,
        connection_id: "scoped-agent",
        event: u.request_kind,
        entity_type: "project",
        entity_id: project,
      }));
    return updates;
  }
  if (
    [
      "memory_sources",
      "memory_versions",
      "project_handoffs",
      "agent_connections",
    ].includes(table)
  )
    return [];
  throw Error(
    "This dashboard collection is unavailable for the selected provider",
  );
}
