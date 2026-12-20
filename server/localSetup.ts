import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { LocalStorage, localStoragePath } from "./localStorage.ts";
import { restoreWithRecovery } from "./restoreRecovery.ts";
import { createGateway } from "./gateway.ts";
import { readBinding } from "./storageBindings.ts";

export async function selectLocalSetupProject(home: string, name = "Local project") {
  const path = localStoragePath(home);
  if (!existsSync(path)) return setupLocalProject(home, name);
  const storage = new LocalStorage(path);
  let projects: { id: string; name: string }[];
  try {
    projects = storage.database.prepare("SELECT id,name FROM projects ORDER BY name,id").all() as typeof projects;
  } finally {
    storage.close();
  }
  if (!projects.length) return setupLocalProject(home, name);
  if (projects.length !== 1)
    throw Error("Choose an existing Local project with --project UUID: " + projects.map(project => `${project.name} (${project.id})`).join(", "));
  const binding = readBinding(home, projects[0].id);
  if (binding?.provider !== "local") throw Error("Local project has no authorized storage binding. Reconnect explicitly.");
  return projects[0].id;
}

export async function setupLocalProject(home: string, name: string) {
  const path = localStoragePath(home);
  const writer = new LocalStorage(path);
  const probe = randomUUID();
  try {
    const db = writer.database;
    if (db.prepare("PRAGMA user_version").get()?.user_version !== 2 ||
      db.prepare("PRAGMA foreign_keys").get()?.foreign_keys !== 1 ||
      db.prepare("PRAGMA journal_mode").get()?.journal_mode !== "wal" ||
      Number(db.prepare("PRAGMA busy_timeout").get()?.timeout) < 3000)
      throw Error("Local SQLite settings are incompatible");

    db.exec("CREATE TABLE IF NOT EXISTS local_setup_probes(id TEXT PRIMARY KEY)");
    writer.transaction(() => db.prepare("INSERT INTO local_setup_probes VALUES(?)").run(probe));
    try {
      const reader = new LocalStorage(path);
      try {
        if (reader.database.prepare("SELECT id FROM local_setup_probes WHERE id=?").get(probe)?.id !== probe)
          throw Error("Local SQLite probe readback failed");
      } finally {
        reader.close();
      }
    } finally {
      writer.transaction(() => db.prepare("DELETE FROM local_setup_probes WHERE id=?").run(probe));
    }
  } finally {
    writer.close();
  }

  const project = randomUUID();
  try {
    restoreWithRecovery(home, {
      schema_version: 2,
      provider: "local",
      project: { id: project, name, revision: 0 },
      records: [],
      updates: [],
    });
  } catch (error) {
    if (error instanceof Error)
      throw Error(`${error.message}. If setup left an unfinished restore, run storage recover-restore --project ${project} --approve.`, { cause: error });
    throw error;
  }
  const state = await createGateway({ CONTINUUM_ROUTING_HOME: home })("get_project_state", { project_id: project }) as { project_id?: string; revision?: number };
  if (state.project_id !== project || state.revision !== 0)
    throw Error(`Local binding readback failed for ${project}. Stored data was retained.`);
  return project;
}
