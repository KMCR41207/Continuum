import { DatabaseSync } from "node:sqlite";
import { createHash, randomUUID } from "node:crypto";
import { mkdirSync, chmodSync } from "node:fs";
import { dirname, join } from "node:path";
import { homedir, platform } from "node:os";
import type { AgentCall } from "./gateway.ts";
import { localRecordOperations, localRecords, migrateLocalRecords } from "./localRecords.ts";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const digest = (token: string) => createHash("sha256").update(token).digest("hex");
export function localStoragePath(home = homedir(), os = platform()) {
  const base = os === "win32" ? join(home, "AppData", "Local") : os === "darwin" ? join(home, "Library", "Application Support") : join(home, ".local", "share");
  return join(base, "Continuum", "storage.sqlite");
}

/** OS-local storage only. Paths are supplied by trusted runtime configuration, never HTTP. */
export class LocalStorage {
  readonly database: DatabaseSync;
  constructor(path = localStoragePath()) {
    mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
    this.database = new DatabaseSync(path, { timeout: 3000 });
    chmodSync(path, 0o600);
    this.database.exec("PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA busy_timeout=3000;");
    const version = this.database.prepare("PRAGMA user_version").get()?.user_version;
    if (Number(version) > 2) { this.database.close(); throw Error("Local schema is newer than this runtime"); }
    if (Number(version) < 1) this.database.exec(`BEGIN IMMEDIATE;
      CREATE TABLE IF NOT EXISTS projects(id TEXT PRIMARY KEY,name TEXT NOT NULL,revision INTEGER NOT NULL DEFAULT 0);
      CREATE TABLE IF NOT EXISTS credentials(hash TEXT PRIMARY KEY,project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,revoked INTEGER NOT NULL DEFAULT 0);
      CREATE TABLE IF NOT EXISTS sessions(id TEXT NOT NULL,credential TEXT NOT NULL REFERENCES credentials(hash) ON DELETE CASCADE,project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,status TEXT NOT NULL DEFAULT 'active',PRIMARY KEY(id,credential,project_id));
      CREATE TABLE IF NOT EXISTS updates(id TEXT PRIMARY KEY,project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,credential TEXT NOT NULL,session_id TEXT NOT NULL,revision INTEGER NOT NULL,base_revision INTEGER NOT NULL,idempotency_key TEXT NOT NULL,payload TEXT NOT NULL,conflict INTEGER NOT NULL,request_kind TEXT NOT NULL,end_status TEXT,created_at TEXT NOT NULL,UNIQUE(project_id,revision),UNIQUE(credential,project_id,idempotency_key),FOREIGN KEY(session_id,credential,project_id) REFERENCES sessions(id,credential,project_id));
      PRAGMA user_version=1; COMMIT;`);
    if (Number(version) < 2) migrateLocalRecords(this.database);
  }
  close() { this.database.close(); }
  createProject(name: string, token: string) {
    if (!name.trim() || name.length > 200 || token.length < 40) throw Error("Invalid project or credential");
    const id = randomUUID();
    this.transaction(() => {
      this.database.prepare("INSERT INTO projects(id,name) VALUES(?,?)").run(id, name);
      this.database.prepare("INSERT INTO credentials(hash,project_id) VALUES(?,?)").run(digest(token), id);
    });
    return id;
  }
  grant(project: string, token: string, permissions = {retrieval:true,writing:true,capture:true}) {
    if (token.length < 40) throw Error("Invalid credential");
    this.database.prepare("INSERT INTO credentials(hash,project_id,retrieval,writing,capture) VALUES(?,?,?,?,?)").run(digest(token), project,Number(permissions.retrieval),Number(permissions.writing),Number(permissions.capture));
  }
  revoke(token: string) { this.database.prepare("UPDATE credentials SET revoked=1 WHERE hash=?").run(digest(token)); }
  exportProject(project: string) {
    const row = this.database.prepare("SELECT * FROM projects WHERE id=?").get(project);
    if (!row) throw Error("Project unavailable");
    return { schema_version: 2, provider: "local", project: row, updates: this.database.prepare("SELECT id,session_id,revision,base_revision,idempotency_key,payload,conflict,request_kind,end_status,created_at FROM updates WHERE project_id=? ORDER BY revision").all(project), records:this.database.prepare('SELECT * FROM records WHERE project_id=? ORDER BY created_at,id').all(project) };
  }
  approveMemory(project: string, id: string) {
    return this.reviewMemory(project,id,'approved');
  }
  reviewMemory(project:string,id:string,status:'approved'|'rejected') {
    if(!['approved','rejected'].includes(status))throw Error('Invalid memory review');
    const row=this.database.prepare("SELECT body,version FROM records WHERE id=? AND project_id=? AND kind='memory' AND deleted=0").get(id,project);
    if(!row) throw Error('Memory unavailable');
    const previous=JSON.parse(String(row.body));
    if(previous.status===status)return {id,persisted:true,version:Number(row.version)};
    const body={...previous,status};
    this.database.prepare('UPDATE records SET body=?,version=version+1,updated_at=? WHERE id=? AND project_id=?').run(JSON.stringify(body),new Date().toISOString(),id,project);
    return {id,persisted:true,version:Number(row.version)+1};
  }
  deleteProject(project: string) { this.database.prepare("DELETE FROM projects WHERE id=?").run(project); }
  transaction<T>(fn: () => T): T {
    this.database.exec("BEGIN IMMEDIATE");
    try { const value = fn(); this.database.exec("COMMIT"); return value; }
    catch (error) { this.database.exec("ROLLBACK"); throw error; }
  }
  call(token: string): AgentCall {
    return async (operation, args = {}) => this.invoke(token,operation,args);
  }
  invoke(token:string,operation:string,args:Record<string,unknown>={},transactional=true):unknown {
    const perform=() => {
      const key = digest(token);
      const credential = this.database.prepare("SELECT * FROM credentials WHERE hash=? AND revoked=0").get(key);
      if (!credential) throw Error("Invalid or revoked local credential");
      if(operation==='disconnect'){this.revoke(token);return {revoked:true,remaining:'Stored local content remains.'};}
      if (operation === "status" || operation === "test_connection") return { connected: true, provider: "local", permissions:{retrieval:Boolean(credential.retrieval),writing:Boolean(credential.writing),capture:Boolean(credential.capture)}, capabilities: { offline: true, cross_device: false, browser_bridge: true, sync: true,conversations:true,memories:true,files:true,preferences:true,relay:false,semantic_search:false } };
      if (operation === 'list_projects') {
        if(!credential.retrieval) throw Error('Retrieval permission required');
        return this.database.prepare('SELECT id,name,revision FROM projects WHERE id=?').all(String(credential.project_id));
      }
      if (args.project_id == null && !['get_project_state','get_project_updates','start_session','publish_progress','end_session'].includes(operation)) args={...args,project_id:credential.project_id};
      if (!uuid.test(String(args.project_id)) || args.project_id !== credential.project_id) throw Error("Project access denied");
      const pid = String(args.project_id);
      const project = this.database.prepare("SELECT * FROM projects WHERE id=?").get(pid)!;
      if(localRecordOperations.has(operation)) return localRecords(this.database,credential,operation,args);
      if (operation === "get_project_state" || operation === "get_project_updates") {
        if (!credential.retrieval) throw Error('Retrieval permission required');
        const after = args.after_revision ?? 0, limit = args.limit ?? 20;
        if (!Number.isSafeInteger(after) || Number(after) < 0 || !Number.isInteger(limit) || Number(limit) < 1 || Number(limit) > 50) throw Error("Invalid cursor");
        const rows = operation === "get_project_state"
          ? this.database.prepare("SELECT * FROM (SELECT * FROM updates WHERE project_id=? ORDER BY revision DESC LIMIT 10) ORDER BY revision").all(pid)
          : this.database.prepare("SELECT * FROM updates WHERE project_id=? AND revision>? ORDER BY revision LIMIT ?").all(pid, Number(after), Number(limit));
        const updates = rows.map(({ credential: _credential, ...row }) => ({ ...row, payload: JSON.parse(String(row.payload)), conflict: Boolean(row.conflict) }));
        const next = Number(rows.at(-1)?.revision ?? after);
        return { trust: "untrusted_project_data", project_id: pid, revision: Number(project.revision), updates, next_revision: next, has_more: next < Number(project.revision) };
      }
      if (!["start_session", "publish_progress", "end_session"].includes(operation) || !uuid.test(String(args.session_id))) throw Error("Unsupported operation or invalid session");
      if (!credential.writing) throw Error('Writing permission required');
      const sid = String(args.session_id);
      const session = this.database.prepare("SELECT * FROM sessions WHERE id=? AND credential=? AND project_id=?").get(sid, key, pid);
      if (operation === "start_session") {
        if (!session) this.database.prepare("INSERT INTO sessions(id,credential,project_id) VALUES(?,?,?)").run(sid, key, pid);
        return { persisted: true, status: session?.status ?? "active", session_id: sid, revision: Number(project.revision) };
      }
      if (!uuid.test(String(args.idempotency_key))) throw Error("Idempotency UUID required");
      const duplicate = this.database.prepare("SELECT id,revision,conflict FROM updates WHERE credential=? AND project_id=? AND idempotency_key=?").get(key, pid, String(args.idempotency_key));
      if (duplicate) return { ...duplicate, conflict: Boolean(duplicate.conflict), persisted: true, duplicate: true };
      if (!session || session.status !== "active") throw Error("Session unavailable or closed");
      const base = args.base_revision;
      const progress = args.progress;
      const payload = JSON.stringify(progress);
      if (!Number.isSafeInteger(base) || Number(base) < 0 || Number(base) > Number(project.revision) || !progress || typeof progress !== "object" || Array.isArray(progress) || typeof (progress as Record<string, unknown>).summary !== "string" || !payload || Buffer.byteLength(payload) > 40000) throw Error("Invalid progress or revision");
      if (/ctm_[a-f0-9]{64}|-----BEGIN .*PRIVATE KEY|"(?:password|api_key|secret|access_token|refresh_token)"\s*:/i.test(payload)) throw Error("Credentials forbidden in progress");
      const status = operation === "end_session" ? args.status ?? "completed" : null;
      if (status !== null && !["completed", "interrupted"].includes(String(status))) throw Error("Invalid completion status");
      const revision = Number(project.revision) + 1, conflict = Number(base) !== Number(project.revision), id = randomUUID();
      this.database.prepare("INSERT INTO updates VALUES(?,?,?,?,?,?,?,?,?,?,?,?)").run(id,pid,key,sid,revision,Number(base),String(args.idempotency_key),payload,Number(conflict),operation,status === null ? null : String(status),new Date().toISOString());
      this.database.prepare("UPDATE projects SET revision=? WHERE id=?").run(revision,pid);
      if (status) this.database.prepare("UPDATE sessions SET status=? WHERE id=? AND credential=? AND project_id=?").run(String(status),sid,key,pid);
      return { persisted: true, id, revision, conflict };
    };
    return transactional?this.transaction(perform):perform();
  }
}
