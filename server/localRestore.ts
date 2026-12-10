import {createHash} from 'node:crypto';
import {z} from 'zod';
import {LocalStorage} from './localStorage.ts';
import {checkRecordPayload} from './localRecords.ts';
import {conversationSchema} from '../src/lib/memory.ts';
const uuid=z.uuid(),timestamp=z.iso.datetime();
const backupSchema=z.object({schema_version:z.literal(2),provider:z.literal('local'),project:z.object({id:uuid,name:z.string().trim().min(1).max(200),revision:z.number().int().nonnegative()}),records:z.array(z.object({id:uuid,project_id:uuid,kind:z.enum(['conversation','memory','file','preferences']),external_key:z.string().max(2048).nullable(),body:z.string(),version:z.number().int().positive(),deleted:z.union([z.literal(0),z.literal(1)]),created_at:timestamp,updated_at:timestamp})).max(100000),updates:z.array(z.object({id:uuid,session_id:uuid,revision:z.number().int().positive(),base_revision:z.number().int().nonnegative(),idempotency_key:uuid,payload:z.string(),conflict:z.union([z.literal(0),z.literal(1)]),request_kind:z.enum(['publish_progress','end_session']),end_status:z.enum(['completed','interrupted']).nullable(),created_at:timestamp})).max(100000)}).strict();
export function inspectLocalBackup(raw:unknown){
 checkRecordPayload(raw,100*1024*1024);
 const backup=backupSchema.parse(raw);
 if(backup.project.revision!==backup.updates.length)throw Error('Backup revision history is incomplete');
 backup.updates.forEach((update,index)=>{
  if(update.revision!==index+1||update.base_revision>=update.revision)throw Error('Invalid backup revision sequence');
  const progress=JSON.parse(update.payload);checkRecordPayload(progress,40000);
  if(typeof progress?.summary!=='string'||(update.request_kind==='end_session')!==Boolean(update.end_status))throw Error('Invalid backup checkpoint');
 });
 for(const row of backup.records){
  if(row.project_id!==backup.project.id)throw Error('Cross-project backup record denied');
  const body=JSON.parse(row.body);checkRecordPayload(body,row.kind==='file'?14000000:row.kind==='conversation'?12000000:40000);
  if(row.kind==='conversation')conversationSchema.parse(body);
  if(row.kind==='memory'&&(typeof body.content!=='string'||!body.content.trim()||body.content.length>4000||!['pending','approved','rejected'].includes(body.status)))throw Error('Invalid backup memory');
  if(row.kind==='file'&&(typeof body.name!=='string'||!body.name||body.name.length>200||/[\\/\x00]/.test(body.name)||typeof body.base64!=='string'||body.base64.length>13981016||!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(body.base64)||body.size!==Buffer.from(body.base64,'base64').length))throw Error('Invalid backup attachment');
  if(row.kind==='preferences'&&(!body||typeof body!=='object'||Array.isArray(body)))throw Error('Invalid backup preferences');
 }
 return backup;
}
export function localBackupFingerprint(raw:unknown){
 const backup=inspectLocalBackup(raw);
 const records=[...backup.records].sort((a,b)=>a.id.localeCompare(b.id));
 return createHash('sha256').update(JSON.stringify({...backup,records})).digest('hex');
}
/** Owner-approved restore only. Existing projects and old credentials are never overwritten. */
export function restoreLocalBackup(storage:LocalStorage,raw:unknown,newToken:string){
 const backup=inspectLocalBackup(raw),db=storage.database,pid=backup.project.id;
 const expected=localBackupFingerprint(backup);
 return storage.transaction(()=>{
  if(db.prepare('SELECT 1 FROM projects WHERE id=?').get(pid))throw Error('Project already exists; restore into a clean local runtime');
  db.prepare('INSERT INTO projects(id,name,revision) VALUES(?,?,?)').run(pid,backup.project.name,backup.project.revision);
  storage.grant(pid,newToken);
  for(const row of backup.records)db.prepare('INSERT INTO records VALUES(?,?,?,?,?,?,?,?,?)').run(row.id,pid,row.kind,row.external_key,row.body,row.version,row.deleted,row.created_at,row.updated_at);
  for(const update of backup.updates){
   // The export intentionally omits credential identities. Keep each original
   // idempotency key without conflating two original agents that reused a key.
   const historical=createHash('sha256').update('restored-history:'+pid+':'+update.id).digest('hex');
   db.prepare('INSERT INTO credentials(hash,project_id,revoked,retrieval,writing,capture) VALUES(?,?,1,0,0,0)').run(historical,pid);
   db.prepare('INSERT OR IGNORE INTO sessions(id,credential,project_id) VALUES(?,?,?)').run(update.session_id,historical,pid);
   db.prepare('INSERT INTO updates VALUES(?,?,?,?,?,?,?,?,?,?,?,?)').run(update.id,pid,historical,update.session_id,update.revision,update.base_revision,update.idempotency_key,update.payload,update.conflict,update.request_kind,update.end_status,update.created_at);
   if(update.end_status)db.prepare('UPDATE sessions SET status=? WHERE id=? AND credential=? AND project_id=?').run(update.end_status,update.session_id,historical,pid);
  }
  if(localBackupFingerprint(storage.exportProject(pid))!==expected)throw Error('Restored records did not match the backup; no project was restored');
  return {restored:true,verified_local:true,provider:'local',project_id:pid,records:backup.records.length,updates:backup.updates.length,credentials_restored:false};
 });
}
