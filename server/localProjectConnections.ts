import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { LocalStorage, localStoragePath } from "./localStorage.ts";
import { readBinding } from "./storageBindings.ts";
import type { AgentCall } from "./gateway.ts";

export const localClients = ["codex", "cursor", "claude-code", "kiro"] as const;
const connectionPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

function storage(home: string) {
  const db = new LocalStorage(localStoragePath(home));
  db.database.exec(`
    CREATE TABLE IF NOT EXISTS local_project_links(
      project TEXT PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,
      descriptor TEXT NOT NULL UNIQUE
    );
    CREATE TABLE IF NOT EXISTS local_project_clients(
      id TEXT PRIMARY KEY,
      project TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      client TEXT NOT NULL,
      permission TEXT NOT NULL,
      revoked INTEGER NOT NULL DEFAULT 0,
      last_read TEXT,
      last_publish TEXT
    );
  `);
  return db;
}

function ownerToken(home: string, project: string) {
  const binding = readBinding(home, project);
  if (binding?.provider !== "local") throw Error("This setup link requires Local SQLite on the originating device");
  return binding.token;
}

function clientToken(owner: string, id: string) {
  return "ctm_" + createHmac("sha256", owner).update("continuum-local-client:" + id).digest("hex");
}

function parseLink(input: string) {
  const url = new URL(input);
  const id = url.pathname.match(/^\/connect\/p\/(cprj_[a-f0-9]{48})$/)?.[1];
  const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (!id || url.username || url.password || url.search || url.hash ||
    (url.protocol !== "https:" && !(url.protocol === "http:" && loopback))) {
    throw Error("Use a Continuum project setup URL without credentials or query parameters");
  }
  return { origin: url.origin, id };
}

export async function manageLocalProjectLink(home: string, project: string, action: string, origin: string) {
  if (!["create", "rotate", "revoke"].includes(action)) throw Error("Invalid project link action");
  const token = ownerToken(home, project);
  const db = storage(home);
  try {
    await db.call(token)("get_project_state", { project_id: project });
    const site = parseLink(origin.replace(/\/$/, "") + "/connect/p/cprj_" + "0".repeat(48)).origin;
    return db.transaction(() => {
      if (action === "revoke") {
        db.database.prepare("DELETE FROM local_project_links WHERE project=?").run(project);
        return { revoked: true, project_id: project };
      }
      const existing = db.database.prepare("SELECT descriptor FROM local_project_links WHERE project=?").get(project);
      const id = action === "create" && existing ? String(existing.descriptor) : "cprj_" + randomBytes(24).toString("hex");
      db.database.prepare("INSERT INTO local_project_links VALUES(?,?) ON CONFLICT(project) DO UPDATE SET descriptor=excluded.descriptor").run(project, id);
      return { project_id: project, provider: "local", setup_url: site + "/connect/p/" + id };
    });
  } finally {
    db.close();
  }
}

export function authorizeLocalProjectClient(home: string, setupUrl: string, client: string, permission: string) {
  if (!(localClients as readonly string[]).includes(client)) throw Error("Choose Codex, Cursor, Claude Code or Kiro");
  if (permission !== "read" && permission !== "read-write") throw Error("Choose read or read-write");
  const { id: descriptor } = parseLink(setupUrl);
  const db = storage(home);
  try {
    return db.transaction(() => {
      const row = db.database.prepare("SELECT project FROM local_project_links WHERE descriptor=?").get(descriptor);
      if (!row) throw Error("Setup link is unavailable on this device or has been revoked");
      const project = String(row.project);
      const owner = ownerToken(home, project);
      const state = db.invoke(owner, "get_project_state", { project_id: project }, false) as { revision: number };
      const id = randomUUID();
      db.grant(project, clientToken(owner, id), { retrieval: true, writing: permission === "read-write", capture: false });
      db.database.prepare("INSERT INTO local_project_clients(id,project,client,permission) VALUES(?,?,?,?)").run(id, project, client, permission);
      return { connection_id: id, project_id: project, provider: "local", client, permission, provider_revision: state.revision, state: "awaiting_client_read" };
    });
  } finally {
    db.close();
  }
}

export function localProjectClientGateway(home: string, id: string): AgentCall {
  if (!connectionPattern.test(id)) throw Error("Invalid client connection ID");
  return async (operation, payload = {}) => {
    const supported = [
      "status", "test_connection", "get_project_state", "get_project_updates", "start_session", "publish_progress", "end_session",
      "list_projects", "get_project_context", "search_conversations", "get_conversation",
      "get_recent_context", "search_memory", "recall_memory", "save_project_note", "save_memory", "update_memory",
    ];
    if (!supported.includes(operation)) throw Error("Operation unavailable for this project connection");
    const db = storage(home);
    try {
      return db.transaction(() => {
        const row = db.database.prepare("SELECT * FROM local_project_clients WHERE id=? AND revoked=0").get(id);
        if (!row) throw Error("Client connection is unavailable or revoked");
        const project = String(row.project);
        if (payload.project_id !== undefined && payload.project_id !== project) throw Error("Project scope denied");
        const owner = ownerToken(home, project);
        db.invoke(owner, "status", {}, false);
        const token = clientToken(owner, id);
        const result = db.invoke(token, operation, { ...payload, project_id: project }, false);
        const time = new Date().toISOString();
        if (["get_project_state", "get_project_updates", "get_project_context", "get_conversation", "recall_memory"].includes(operation)) {
          db.database.prepare("UPDATE local_project_clients SET last_read=? WHERE id=?").run(time, id);
        }
        if ((operation === "publish_progress" || operation === "end_session") && (result as { persisted?: boolean }).persisted === true) {
          db.database.prepare("UPDATE local_project_clients SET last_publish=? WHERE id=?").run(time, id);
        }
        return result;
      });
    } finally {
      db.close();
    }
  };
}

export function manageLocalProjectClients(home: string, project: string, revoke?: string) {
  const token = ownerToken(home, project);
  const db = storage(home);
  try {
    return db.transaction(() => {
      db.invoke(token, "get_project_state", { project_id: project }, false);
      if (revoke) {
        if (!connectionPattern.test(revoke)) throw Error("Invalid client connection ID");
        if (db.database.prepare("UPDATE local_project_clients SET revoked=1 WHERE id=? AND project=?").run(revoke, project).changes !== 1)
          throw Error("Client connection unavailable for this project");
        db.revoke(clientToken(token, revoke));
        return { revoked: true, connection_id: revoke };
      }
      return db.database.prepare("SELECT id,project,client,permission,revoked,last_read,last_publish FROM local_project_clients WHERE project=? ORDER BY rowid DESC").all(project)
        .map(row => ({ ...row, provider: "local", transport: "stdio", state: row.revoked ? "revoked" : row.last_read && row.last_publish ? "read_write_verified" : row.last_read ? "read_verified" : "awaiting_client_read" }));
    });
  } finally {
    db.close();
  }
}
