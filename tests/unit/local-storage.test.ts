import { afterEach, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { LocalStorage, localStoragePath } from '../../server/localStorage';
import { createGateway } from '../../server/gateway';
const dirs: string[] = [], stores: LocalStorage[] = [];
afterEach(() => { for (const s of stores.splice(0)) s.close(); for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });
function setup() {
  const dir = mkdtempSync(join(tmpdir(), 'continuum-sqlite-')); dirs.push(dir);
  const path = join(dir, 'test.sqlite');
  const s = new LocalStorage(path); stores.push(s);
  const token = 'a'.repeat(64), project_id = s.createProject('QA', token);
  return { s, path, token, project_id, call: s.call(token), dir };
}
it('persists all five sync operations, deduplicates and retains stale concurrent reports', async () => {
  const { s, path, token, project_id, call } = setup();
  const session_id = randomUUID();
  expect(await call('start_session', { project_id, session_id })).toMatchObject({ persisted: true });
  const args = { project_id, session_id, base_revision: 0, idempotency_key: randomUUID(), progress: { summary: 'First' } };
  expect(await call('publish_progress', args)).toMatchObject({ persisted: true, revision: 1, conflict: false });
  expect(await call('publish_progress', args)).toMatchObject({ revision: 1, duplicate: true });
  expect(await call('publish_progress', { ...args, idempotency_key: randomUUID() })).toMatchObject({ revision: 2, conflict: true });
  expect(await call('get_project_updates', { project_id, after_revision: 0, limit: 1 })).toMatchObject({ revision: 2, next_revision: 1, has_more: true });
  expect(await call('end_session', { ...args, base_revision: 2, idempotency_key: randomUUID(), status: 'completed' })).toMatchObject({ revision: 3, persisted: true });
  const other = new LocalStorage(path); stores.push(other);
  expect(await other.call(token)('get_project_state', { project_id })).toMatchObject({ revision: 3 });
  expect(s.exportProject(project_id).updates).toHaveLength(3);
  s.deleteProject(project_id);
  await expect(other.call(token)('get_project_state', { project_id })).rejects.toThrow(/credential/);
});
it('enforces scoped and revoked credentials and validates transactions', async () => {
  const { s, token, project_id, call } = setup();
  const other = s.createProject('Other', 'b'.repeat(64));
  await expect(call('get_project_state', { project_id: other })).rejects.toThrow(/access/);
  await expect(s.call('wrong')('status')).rejects.toThrow(/credential/);
  const session_id = randomUUID(); await call('start_session', { project_id, session_id });
  await expect(call('publish_progress', { project_id, session_id, base_revision: 99, idempotency_key: randomUUID(), progress: { summary: 'No' } })).rejects.toThrow();
  expect(await call('get_project_state', { project_id })).toMatchObject({ revision: 0 });
  s.revoke(token); await expect(call('get_project_state', { project_id })).rejects.toThrow(/revoked/);
});
it('uses WAL, foreign keys, finite busy timeout and the selected local gateway without network', async () => {
  const { s } = setup();
  expect(s.database.prepare('PRAGMA journal_mode').get()?.journal_mode).toBe('wal');
  expect(s.database.prepare('PRAGMA foreign_keys').get()?.foreign_keys).toBe(1);
  expect(s.database.prepare('PRAGMA busy_timeout').get()?.timeout).toBe(3000);
  const dir = mkdtempSync(join(tmpdir(), 'continuum-home-')); dirs.push(dir);
  const local = new LocalStorage(localStoragePath(dir)); stores.push(local);
  const token = 'c'.repeat(64), project_id = local.createProject('Offline', token);
  const call = createGateway({ CONTINUUM_STORAGE_PROVIDER: 'local', CONTINUUM_LOCAL_HOME: dir, CONTINUUM_TOKEN: token });
  expect(await call('get_project_state', { project_id })).toMatchObject({ revision: 0 });
  expect(() => createGateway({ CONTINUUM_STORAGE_PROVIDER: 'drive' })).toThrow(/unavailable/);
});
