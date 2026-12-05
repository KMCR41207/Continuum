import type { DatabaseSync } from "node:sqlite";
import { createHash, randomUUID } from "node:crypto";
import { conversationSchema } from "../src/lib/memory.ts";

export const localRecordOperations = new Set([
  "capture_conversation", "get_conversation", "search_conversations", "save_memory", "save_project_note",
  "update_memory", "recall_memory", "search_memory", "get_recent_context", "export_memories",
  "get_project_context", "save_project_file", "get_project_file", "list_project_files", "delete_record",
  "get_preferences", "save_preferences",
]);
export function migrateLocalRecords(db: DatabaseSync) {
  db.exec(`BEGIN IMMEDIATE;
    ALTER TABLE credentials ADD COLUMN retrieval INTEGER NOT NULL DEFAULT 1 CHECK(retrieval IN (0,1));
    ALTER TABLE credentials ADD COLUMN writing INTEGER NOT NULL DEFAULT 1 CHECK(writing IN (0,1));
    ALTER TABLE credentials ADD COLUMN capture INTEGER NOT NULL DEFAULT 1 CHECK(capture IN (0,1));
    CREATE TABLE records(id TEXT PRIMARY KEY,project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      kind TEXT NOT NULL CHECK(kind IN ('conversation','memory','file','preferences')),external_key TEXT,
      body TEXT NOT NULL,version INTEGER NOT NULL DEFAULT 1,deleted INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,updated_at TEXT NOT NULL,UNIQUE(project_id,kind,external_key));
    CREATE INDEX records_project_kind ON records(project_id,kind,deleted);
    PRAGMA user_version=2; COMMIT;`);
}
export function checkRecordPayload(value: unknown, maximum = 40000) {
  const raw = JSON.stringify(value);
  if (!raw || Buffer.byteLength(raw) > maximum) throw Error("Record exceeds size limit");
  if (/ctm_[a-f0-9]{64}|-----BEGIN .*PRIVATE KEY|"(?:password|api_key|secret|access_token|refresh_token)"\s*:/i.test(raw)) throw Error("Credentials forbidden in records");
  return raw;
}
type Row = Record<string, unknown>;
export function localRecords(db: DatabaseSync, credential: Row, operation: string, args: Record<string, unknown>) {
  const pid = String(credential.project_id);
  const write = ["save_memory","save_project_note","update_memory","save_preferences","save_project_file","delete_record"].includes(operation);
  if (operation === "capture_conversation" ? !credential.capture : write ? !credential.writing : !credential.retrieval) throw Error("Permission denied");
  const now = new Date().toISOString();
  const decode = (row: Row) => ({ ...JSON.parse(String(row.body)), id: row.id, project_id: pid, version: row.version, created_at: row.created_at, updated_at: row.updated_at });
  const rows = (kind: string) => db.prepare("SELECT * FROM records WHERE project_id=? AND kind=? AND deleted=0 ORDER BY updated_at DESC,id").all(pid,kind);
  const find = (kind?: string) => {
    const row = db.prepare("SELECT * FROM records WHERE id=? AND project_id=? AND deleted=0").get(String(args.id),pid);
    if (!row || (kind && row.kind !== kind)) throw Error("Record unavailable");
    return row;
  };
  const put = (kind: string, body: unknown, external: string | null = null, old?: Row) => {
    const raw = checkRecordPayload(body,kind === 'file' ? 14000000 : kind === 'conversation' ? 12000000 : 40000);
    const id = old ? String(old.id) : randomUUID();
    if (old) db.prepare("UPDATE records SET body=?,version=version+1,updated_at=? WHERE id=? AND project_id=? AND version=?").run(raw,now,id,pid,Number(old.version));
    else db.prepare("INSERT INTO records(id,project_id,kind,external_key,body,created_at,updated_at) VALUES(?,?,?,?,?,?,?)").run(id,pid,kind,external,raw,now,now);
    return { id, persisted:true, version:old ? Number(old.version)+1 : 1 };
  };
  if (operation === "capture_conversation") {
    const body = conversationSchema.parse(args.conversation);
    const source = body.metadata?.source_url ?? body.metadata?.url ?? body.metadata?.conversation_id;
    let identity: string;
    if (typeof source === 'string' && source.length <= 2048) identity = `${body.platform}:${source}`;
    else identity = JSON.stringify(body);
    const key = createHash('sha256').update(identity).digest('hex');
    const old = db.prepare("SELECT * FROM records WHERE project_id=? AND kind='conversation' AND external_key=?").get(pid,key);
    if (old?.deleted) throw Error("Conversation deleted; explicit new import identity required");
    if (old) {
      const previous = JSON.parse(String(old.body));
      if (JSON.stringify(previous) === JSON.stringify(body)) return { id:old.id, persisted:true, duplicate:true, version:old.version };
      if (previous.messages.length > body.messages.length) return { id:old.id, persisted:true, stale:true, version:old.version };
    }
    return put('conversation',body,key,old);
  }
  if (operation === 'get_conversation') return decode(find('conversation'));
  if (operation === 'save_memory' || operation === 'save_project_note') {
    if (typeof args.content !== 'string' || !args.content.trim() || args.content.length > 4000) throw Error('Invalid memory content');
    return put('memory',{ content:args.content.trim(), category:args.category ?? 'Facts', status:'pending', source:'agent' });
  }
  if (operation === 'update_memory') {
    const old = find('memory');
    if (old.version !== args.version || typeof args.content !== 'string' || !args.content.trim() || args.content.length > 4000) throw Error('Memory version or content invalid');
    return put('memory',{ ...decode(old), content:args.content.trim(), status:'pending' },null,old);
  }
  if (operation === 'recall_memory') {
    const row = decode(find('memory')); if (row.status !== 'approved') throw Error('Memory not approved'); return row;
  }
  if (operation === 'save_preferences') {
    if (!args.preferences || typeof args.preferences !== 'object' || Array.isArray(args.preferences)) throw Error('Invalid preferences');
    return put('preferences',args.preferences,'preferences',rows('preferences')[0]);
  }
  if (operation === 'get_preferences') return rows('preferences').map(decode)[0] ?? {};
  if (operation === 'save_project_file') {
    if (typeof args.name !== 'string' || !args.name || args.name.length > 200 || /[\\/\x00]/.test(args.name) || typeof args.base64 !== 'string' || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(args.base64) || args.base64.length > 13981016) throw Error('Invalid file or size (10 MiB maximum)');
    return put('file',{name:args.name,base64:args.base64,size:Buffer.from(args.base64,'base64').length});
  }
  if (operation === 'get_project_file') return decode(find('file'));
  if (operation === 'list_project_files') return rows('file').map(row => { const {base64:_,...meta}=decode(row); return meta; });
  if (operation === 'delete_record') { const row=find(); db.prepare("UPDATE records SET deleted=1,version=version+1,updated_at=? WHERE id=? AND project_id=?").run(now,String(row.id),pid); return {id:row.id,deleted:true}; }
  const limit = args.limit ?? 20, offset=args.offset ?? 0;
  if (!Number.isInteger(limit) || Number(limit)<1 || Number(limit)>100 || !Number.isInteger(offset) || Number(offset)<0 || Number(offset)>100000 || (args.query !== undefined && (typeof args.query !== 'string' || args.query.length>1000))) throw Error('Invalid pagination or query');
  if (operation === 'get_project_context') return { project:db.prepare('SELECT * FROM projects WHERE id=?').get(pid), memories:rows('memory').map(decode).filter(x=>x.status==='approved').slice(0,20), conversations:rows('conversation').map(decode).map(({messages:_,...rest})=>rest).slice(0,20) };
  const matches = rows(operation === 'search_conversations' ? 'conversation' : 'memory').map(decode)
    .filter(row => operation === 'search_conversations' || row.status === 'approved')
    .filter(row => !args.query || String(row.content ?? row.title ?? '').toLowerCase().includes(String(args.query).toLowerCase()));
  return matches.slice(Number(offset),Number(offset)+Number(limit));
}
