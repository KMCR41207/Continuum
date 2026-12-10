import {createHash,randomUUID} from 'node:crypto';
import {LocalStorage} from './localStorage.ts';
import {checkRecordPayload} from './localRecords.ts';
import type {DriveTransport,DriveFile} from './driveTransport.ts';
import {DriveCursorExpiredError} from './driveTransport.ts';
import {z} from 'zod';

const eventSchema=z.object({schema_version:z.literal(1),event_id:z.uuid(),account_id:z.string().min(1).max(200),project_id:z.uuid(),project_name:z.string().min(1).max(200),actor_id:z.uuid(),lamport:z.number().int().positive().max(Number.MAX_SAFE_INTEGER),created_at:z.iso.datetime(),operation:z.string().max(50),args:z.record(z.string(),z.unknown()),record:z.record(z.string(),z.unknown()).optional(),record_parents:z.array(z.uuid()).max(10000).optional()}).strict();
type Event=z.infer<typeof eventSchema>;
const mutations=new Set(['start_session','publish_progress','end_session','capture_conversation','save_memory','save_project_note','update_memory','save_project_file','delete_record','save_preferences','review_memory']);
const hash=(s:string)=>createHash('sha256').update(s).digest('hex');
export function inspectDriveBackup(raw:unknown,account:string){
 checkRecordPayload(raw,100*1024*1024);
 const backup=z.object({schema_version:z.literal(1),provider:z.literal('drive'),account_id:z.string(),project:z.object({id:z.uuid(),name:z.string().min(1).max(200)}).strict(),events:z.array(eventSchema).max(100000)}).strict().parse(raw);
 if(backup.account_id!==account)throw Error('Backup belongs to a different Google account');
 const ids=new Set<string>();for(const event of backup.events){if(event.account_id!==account||event.project_id!==backup.project.id||ids.has(event.event_id))throw Error('Invalid backup account, project or duplicate event');if(!mutations.has(event.operation))throw Error('Unknown Drive event operation');ids.add(event.event_id);}
 return backup;
}
/** Account-specific cache. Revisions remain local ingestion cursors, not global transactions. */
export class DriveCache{
 readonly local:LocalStorage;
 readonly actor:string;
 readonly account:string;
 constructor(path:string,account:string){
  this.account=account;
  this.local=new LocalStorage(path);const db=this.local.database;
  db.exec(`CREATE TABLE IF NOT EXISTS drive_meta(key TEXT PRIMARY KEY,value TEXT NOT NULL);
   CREATE TABLE IF NOT EXISTS drive_events(event_id TEXT PRIMARY KEY,project_id TEXT NOT NULL,actor_id TEXT NOT NULL,lamport INTEGER NOT NULL,envelope TEXT NOT NULL,source_key TEXT UNIQUE,pending INTEGER NOT NULL,file_id TEXT,next_attempt INTEGER NOT NULL DEFAULT 0,attempts INTEGER NOT NULL DEFAULT 0,cache_revision INTEGER);
   CREATE TABLE IF NOT EXISTS drive_record_variants(record_id TEXT NOT NULL,event_id TEXT NOT NULL,body TEXT NOT NULL,PRIMARY KEY(record_id,event_id));
   CREATE TABLE IF NOT EXISTS drive_sync_lease(id INTEGER PRIMARY KEY,owner TEXT NOT NULL,expires INTEGER NOT NULL);`);
  if(!db.prepare('PRAGMA table_info(drive_events)').all().some(c=>c.name==='queued_at'))db.exec('ALTER TABLE drive_events ADD COLUMN queued_at TEXT');
  const identity=db.prepare("SELECT value FROM drive_meta WHERE key='account'").get();
  if(identity&&identity.value!==account){this.local.close();throw Error('Drive account cache mismatch');}
  db.prepare("INSERT OR IGNORE INTO drive_meta VALUES('account',?)").run(account);
  db.prepare("INSERT OR IGNORE INTO drive_meta VALUES('actor',?)").run(randomUUID());
  this.actor=String(db.prepare("SELECT value FROM drive_meta WHERE key='actor'").get()!.value);
 }
 close(){this.local.close();}
 attach(project:string,name:string,token:string){
  z.uuid().parse(project);if(!name.trim()||name.length>200)throw Error('Invalid Drive project name');
  this.local.transaction(()=>{
   this.local.database.prepare('INSERT OR IGNORE INTO projects(id,name) VALUES(?,?)').run(project,name);
   this.local.grant(project,token);
  });
 }
 execute(token:string,operation:string,args:Record<string,unknown>={}){
  return this.perform(token,operation,args,false);
 }
 reviewMemory(token:string,project:string,id:string,status:'approved'|'rejected'){
  return this.perform(token,'review_memory',{project_id:project,id,status},true);
 }
 private perform(token:string,operation:string,args:Record<string,unknown>,ownerReview:boolean){
  return this.local.transaction(()=>{
   let result:any;
   if(ownerReview){
    this.local.invoke(token,'get_project_state',{project_id:args.project_id},false);
    const credential=this.local.database.prepare('SELECT writing FROM credentials WHERE hash=? AND revoked=0').get(hash(token));
    if(!credential?.writing)throw Error('Owner review requires write access');
    result=this.local.reviewMemory(String(args.project_id),String(args.id),args.status as 'approved'|'rejected');
   }else result=this.local.invoke(token,operation,args,false) as any;
   if(!mutations.has(operation))return Array.isArray(result)?result:{...result,provider:'drive',revision_scope:'local-cache',sync_status:this.status()};
   const pid=String(args.project_id??this.local.database.prepare('SELECT project_id FROM credentials WHERE hash=?').get(hash(token))?.project_id);
   const project=this.local.database.prepare('SELECT name FROM projects WHERE id=?').get(pid);if(!project)throw Error('Project unavailable');
   // Two offline devices capturing the same source must choose the same record ID.
   const created=result.id?this.local.database.prepare('SELECT * FROM records WHERE id=? AND project_id=?').get(String(result.id),pid):undefined;
   if(created?.external_key&&Number(created.version)===1&&!this.local.database.prepare('SELECT 1 FROM drive_record_variants WHERE record_id=?').get(String(created.id))){
    const digest=hash(JSON.stringify([this.account,pid,created.kind,created.external_key]));
    const stable=`${digest.slice(0,8)}-${digest.slice(8,12)}-8${digest.slice(13,16)}-8${digest.slice(17,20)}-${digest.slice(20,32)}`;
    this.local.database.prepare('UPDATE records SET id=? WHERE id=? AND project_id=?').run(stable,String(created.id),pid);result.id=stable;
   }
   const source=hash(JSON.stringify([token,operation,result.id??args.session_id,result.version??result.revision??0,args.idempotency_key??null]));
   if(!this.local.database.prepare('SELECT 1 FROM drive_events WHERE source_key=?').get(source)){
    const record=result.id?this.local.database.prepare('SELECT * FROM records WHERE id=? AND project_id=?').get(String(result.id),pid):undefined;
    const parents=record?this.recordHeads(String(record.id)).map(x=>x.event_id):[];
    const event:Event={schema_version:1,event_id:randomUUID(),account_id:this.account,project_id:pid,project_name:String(project.name),actor_id:this.actor,lamport:Number(this.local.database.prepare('SELECT coalesce(max(lamport),0)+1 AS n FROM drive_events').get()!.n),created_at:new Date().toISOString(),operation,args:{...args,project_id:pid},...(record?{record,record_parents:parents}: {})};
    checkRecordPayload(event,15000000);
    this.local.database.prepare('INSERT INTO drive_events(event_id,project_id,actor_id,lamport,envelope,source_key,pending,cache_revision) VALUES(?,?,?,?,?,?,1,?)').run(event.event_id,pid,this.actor,event.lamport,JSON.stringify(event),source,operation==='publish_progress'||operation==='end_session'?Number(result.revision):null);
    if(record)this.applyRecord(event);
   }
   return {...result,provider:'drive',revision_scope:'local-cache',cloud_persisted:false,pending_remote:true};
  });
 }
 status(){
  const db=this.local.database;
  const expired=db.prepare("UPDATE drive_events SET pending=2 WHERE pending=1 AND julianday(coalesce(queued_at,json_extract(envelope,'$.created_at')))<=julianday(?)").run(new Date(Date.now()-7*86400000).toISOString());
  if(expired.changes)db.prepare("INSERT OR REPLACE INTO drive_meta VALUES('queue_notice',?)").run(`${expired.changes} offline transfer(s) expired after 7 days. Stored content remains local; these events will not upload.`);
  return {pending:Number(db.prepare('SELECT count(*) AS n FROM drive_events WHERE pending=1').get()!.n),discarded:Number(db.prepare('SELECT count(*) AS n FROM drive_events WHERE pending=2').get()!.n),queue_notice:db.prepare("SELECT value FROM drive_meta WHERE key='queue_notice'").get()?.value??null,last_sync:db.prepare("SELECT value FROM drive_meta WHERE key='last_sync'").get()?.value??null,remote_deletions_detected:Boolean(db.prepare("SELECT 1 FROM drive_meta WHERE key='removed_remote_file'").get()),conflicts:db.prepare('SELECT DISTINCT record_id FROM drive_record_variants').all().filter(x=>this.recordHeads(String(x.record_id)).length>1).length};
 }
 clearQueue(project?:string){
  if(project)z.uuid().parse(project);
  const db=this.local.database;
  const cleared=this.local.transaction(()=>{
   if(db.prepare('SELECT 1 FROM drive_sync_lease WHERE expires>=?').get(Date.now()))throw Error('Drive synchronization is in progress. Retry after it finishes.');
   const result=db.prepare(`UPDATE drive_events SET pending=2 WHERE pending=1${project?' AND project_id=?':''}`).run(...(project?[project]:[]));
   db.prepare("INSERT OR REPLACE INTO drive_meta VALUES('queue_notice',?)").run('Offline transfer queue cleared. Stored local and Drive content remains.');
   return Number(result.changes);
  });
  if(!project)return {...this.status(),cleared};
  const pending=Number(db.prepare('SELECT count(*) AS n FROM drive_events WHERE project_id=? AND pending=1').get(project)!.n);
  return {project_id:project,cleared,pending};
 }
 exportBackup(project:string){
  z.uuid().parse(project);const row=this.local.database.prepare('SELECT name FROM projects WHERE id=?').get(project);if(!row)throw Error('Project unavailable');
  if(this.local.database.prepare('SELECT 1 FROM records r WHERE r.project_id=? AND NOT EXISTS(SELECT 1 FROM drive_record_variants v WHERE v.record_id=r.id) LIMIT 1').get(project)||this.local.database.prepare('SELECT 1 FROM updates u WHERE u.project_id=? AND NOT EXISTS(SELECT 1 FROM drive_events e WHERE e.project_id=u.project_id AND e.cache_revision=u.revision) LIMIT 1').get(project))throw Error('Project contains content without Drive event history; preserve a logical export before recovery');
  return {schema_version:1,provider:'drive',account_id:this.account,project:{id:project,name:String(row.name)},events:this.local.database.prepare('SELECT envelope FROM drive_events WHERE project_id=? ORDER BY lamport,actor_id,event_id').all(project).map(row=>JSON.parse(String(row.envelope)))};
 }
 /** Owner-approved logical event restoration. Existing projects are never merged. */
 restoreBackup(raw:unknown,token:string){
  const backup=inspectDriveBackup(raw,this.account);
  return this.local.transaction(()=>{
   const db=this.local.database,pid=backup.project.id;if(db.prepare('SELECT 1 FROM projects WHERE id=?').get(pid))throw Error('Restore requires a clean project cache; existing data was preserved');
   db.prepare('INSERT INTO projects(id,name) VALUES(?,?)').run(pid,backup.project.name);
   const ordered=[...backup.events].sort((a,b)=>a.lamport-b.lamport||a.actor_id.localeCompare(b.actor_id)||a.event_id.localeCompare(b.event_id));
   for(const event of ordered)this.apply(event,'',false);
   const restoredEvents=this.exportBackup(pid).events;
   const expected=new Map(ordered.map(event=>[event.event_id,JSON.stringify(event)]));
   if(restoredEvents.length!==expected.size||restoredEvents.some(event=>JSON.stringify(event)!==expected.get(event.event_id)))throw Error('Drive backup verification failed; no project was restored');
   // Reuse the exact immutable event identities. Other replicas deduplicate them.
   // Explicit restoration starts a new seven-day upload window, without changing
   // immutable historical timestamps or silently reviving expired ordinary queues.
   db.prepare('UPDATE drive_events SET pending=1,file_id=NULL,next_attempt=0,attempts=0,queued_at=? WHERE project_id=?').run(new Date().toISOString(),pid);
   this.local.grant(pid,token);
   return {restored:true,verified_local:true,provider:'drive',project_id:pid,events:backup.events.length,credentials_restored:false,cloud_persisted:false,revision_scope:'local-cache',sync_status:this.status()};
  });
 }
 private apply(raw:unknown,fileId:string,transactional=true){
  const event=eventSchema.parse(raw);if(event.account_id!==this.account)throw Error('Drive event account mismatch');
  if(!mutations.has(event.operation))throw Error('Unknown Drive event operation');
  checkRecordPayload(event,15000000);
  const perform=()=>{
   const db=this.local.database,existing=db.prepare('SELECT envelope FROM drive_events WHERE event_id=?').get(event.event_id);
   if(existing){if(existing.envelope!==JSON.stringify(event))throw Error('Conflicting reuse of Drive event ID');return;}
   db.prepare('INSERT OR IGNORE INTO projects(id,name) VALUES(?,?)').run(event.project_id,event.project_name);
   let revision:number|null=null;
   if(event.operation==='publish_progress'||event.operation==='end_session'){
    const sid=z.uuid().parse(event.args.session_id),idempotency=z.uuid().parse(event.args.idempotency_key);
    const progress=event.args.progress;if(!progress||typeof progress!=='object'||Array.isArray(progress)||typeof (progress as any).summary!=='string')throw Error('Invalid remote checkpoint');
    checkRecordPayload(progress,40000);
    if(!Number.isSafeInteger(event.args.base_revision)||Number(event.args.base_revision)<0)throw Error('Invalid remote checkpoint cursor');
    const actor=hash('remote:'+event.account_id+':'+event.actor_id);
    // Actor IDs can span projects: use a project-specific, permanently revoked identity.
    const actorKey=hash(actor+':'+event.project_id);
    db.prepare('INSERT OR IGNORE INTO credentials(hash,project_id,revoked,retrieval,writing,capture) VALUES(?,?,1,0,0,0)').run(actorKey,event.project_id);
    db.prepare('INSERT OR IGNORE INTO sessions(id,credential,project_id) VALUES(?,?,?)').run(sid,actorKey,event.project_id);
    if(event.operation==='end_session'&&!['completed','interrupted'].includes(String(event.args.status??'completed')))throw Error('Invalid remote session status');
    const current=Number(db.prepare('SELECT revision FROM projects WHERE id=?').get(event.project_id)!.revision);revision=current+1;
    const payload={...(progress as object),drive_event:{event_id:event.event_id,actor_id:event.actor_id,lamport:event.lamport,source_base_revision:event.args.base_revision}};
    db.prepare('INSERT INTO updates VALUES(?,?,?,?,?,?,?,?,?,?,?,?)').run(event.event_id,event.project_id,actorKey,sid,revision,current,idempotency,JSON.stringify(payload),1,event.operation,event.operation==='end_session'?String(event.args.status??'completed'):null,event.created_at);
    db.prepare('UPDATE projects SET revision=? WHERE id=?').run(revision,event.project_id);
    if(event.operation==='end_session')db.prepare('UPDATE sessions SET status=? WHERE id=? AND credential=? AND project_id=?').run(String(event.args.status??'completed'),sid,actorKey,event.project_id);
   }
   db.prepare('INSERT INTO drive_events(event_id,project_id,actor_id,lamport,envelope,pending,file_id,cache_revision) VALUES(?,?,?,?,?,0,?,?)').run(event.event_id,event.project_id,event.actor_id,event.lamport,JSON.stringify(event),fileId,revision);
   if(event.record)this.applyRecord(event);
  };if(transactional)this.local.transaction(perform);else perform();
 }
 private recordHeads(id:string):Event[]{
  const events=this.local.database.prepare('SELECT e.envelope FROM drive_record_variants v JOIN drive_events e ON e.event_id=v.event_id WHERE v.record_id=?').all(id).map(x=>eventSchema.parse(JSON.parse(String(x.envelope))));
  const superseded=new Set(events.flatMap(x=>x.record_parents??[]));
  return events.filter(x=>!superseded.has(x.event_id)).sort((a,b)=>a.lamport-b.lamport||a.actor_id.localeCompare(b.actor_id)||a.event_id.localeCompare(b.event_id));
 }
 private applyRecord(event:Event){
  const db=this.local.database,r=event.record!;
  z.uuid().parse(r.id);if(r.project_id!==event.project_id||!['conversation','memory','file','preferences'].includes(String(r.kind))||typeof r.body!=='string'||!Number.isSafeInteger(r.version)||Number(r.version)<1||![0,1].includes(Number(r.deleted)))throw Error('Invalid Drive record');
  const body=JSON.parse(r.body);checkRecordPayload(body,15000000);
  if(r.kind==='file'&&(typeof body.name!=='string'||!body.name||body.name.length>200||/[\\/\x00]/.test(body.name)||typeof body.base64!=='string'||body.base64.length>13981016||!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(body.base64)||body.size!==Buffer.from(body.base64,'base64').length))throw Error('Invalid remote file');
  if(event.record_parents?.includes(event.event_id))throw Error('Invalid self-referencing event');
  for(const parent of event.record_parents??[]){const known=db.prepare('SELECT record_id FROM drive_record_variants WHERE event_id=?').get(parent);if(known&&known.record_id!==r.id)throw Error('Cross-record event parent denied');}
  const old=db.prepare('SELECT * FROM records WHERE id=?').get(String(r.id));
  if(old&&old.project_id!==event.project_id)throw Error('Cross-project record denied');
  if(old&&old.kind!==r.kind)throw Error('Record type cannot change');
  db.prepare('INSERT OR IGNORE INTO drive_record_variants VALUES(?,?,?)').run(String(r.id),event.event_id,JSON.stringify(r));
  const heads=this.recordHeads(String(r.id));
  const variants=heads.map(x=>x.record!);
  // Preserve all competing snapshots, and never resurrect a locally observed tombstone.
  const deleted=Boolean(old?.deleted)||variants.some(x=>Boolean(x.deleted));
  const winner=heads.at(-1)!;const snapshot=winner.record!,winnerBody=JSON.parse(String(snapshot.body));
  const merged=variants.length>1?{...winnerBody,conflict:true,conflict_versions:variants.map(x=>({version:x.version,body:JSON.parse(String(x.body)),deleted:Boolean(x.deleted)}))}:winnerBody;
  if(old)db.prepare('UPDATE records SET body=?,version=?,deleted=?,updated_at=? WHERE id=?').run(JSON.stringify(merged),Number(snapshot.version),Number(deleted),winner.created_at,String(r.id));
  else db.prepare('INSERT INTO records VALUES(?,?,?,?,?,?,?,?,?)').run(String(r.id),event.project_id,String(r.kind),typeof r.external_key==='string'?r.external_key:null,JSON.stringify(merged),Number(snapshot.version),Number(deleted),String(r.created_at),winner.created_at);
 }
 async sync(transport:Pick<DriveTransport,'allocateId'|'upload'|'startCursor'|'list'|'changes'|'download'>){
  this.status(); // Expire transmission eligibility before any network side effect.
  const db=this.local.database;
  // Claim a short lease across processes. No SQL transaction is held during network I/O.
  const lease=randomUUID();
  this.local.transaction(()=>{db.prepare('DELETE FROM drive_sync_lease WHERE expires<?').run(Date.now());db.prepare('INSERT INTO drive_sync_lease VALUES(1,?,?)').run(lease,Date.now()+300000);});
  let leaseLost=false;
  const renew=()=>{try{if(db.prepare('UPDATE drive_sync_lease SET expires=? WHERE id=1 AND owner=?').run(Date.now()+300000,lease).changes!==1)leaseLost=true;}catch{leaseLost=true;}};
  const heartbeat=setInterval(renew,10000);heartbeat.unref();
  const held=()=>{renew();if(leaseLost)throw Error('Drive synchronization lease lost; retry retained events');};
  try{
   const pending=db.prepare('SELECT * FROM drive_events WHERE pending=1 AND next_attempt<=? ORDER BY lamport,actor_id,event_id LIMIT 50').all(Date.now());
   for(const row of pending){
    try{
     held();let id=String(row.file_id??'');if(!id){id=await transport.allocateId();held();db.prepare('UPDATE drive_events SET file_id=? WHERE event_id=?').run(id,String(row.event_id));}
     const acknowledgement=await transport.upload(id,JSON.parse(String(row.envelope)));
     if(acknowledgement?.persisted!==true||acknowledgement.file_id!==id)throw Error('Drive did not acknowledge this event; upload retained for retry');
     held();
     db.prepare('UPDATE drive_events SET pending=0,attempts=0 WHERE event_id=?').run(String(row.event_id));
    }catch(error){db.prepare('UPDATE drive_events SET attempts=attempts+1,next_attempt=? WHERE event_id=?').run(Date.now()+Math.min(300000,1000*2**Math.min(8,Number(row.attempts))),String(row.event_id));throw error;}
   }
   let cursor=db.prepare("SELECT value FROM drive_meta WHERE key='cursor'").get()?.value as string|undefined;
   const importFile=async(file:DriveFile)=>{held();if(file.appProperties?.continuum==='event-v1'&&!file.trashed){const event=await transport.download(file.id);held();this.apply(event,file.id);}};
   if(!cursor){
    const initial=await transport.startCursor();let page:string|undefined;const seen=new Set<string>();
    do{const result=await transport.list(page);if(!Array.isArray(result.files))throw Error('Invalid Drive listing');for(const file of result.files)await importFile(file);page=result.nextPageToken;if(page){if(seen.has(page))throw Error('Repeated Drive page cursor');seen.add(page);}}while(page);
    cursor=initial;
   }
   let page=cursor,next:string|undefined;const seen=new Set<string>();
   do{const result=await transport.changes(page);if(!Array.isArray(result.changes))throw Error('Invalid Drive change response');for(const change of result.changes){if(change.removed||change.file?.trashed){db.prepare("INSERT OR REPLACE INTO drive_meta VALUES('removed_remote_file',?)").run(change.fileId);continue;}if(change.file)await importFile(change.file);}
    next=result.newStartPageToken;page=result.nextPageToken??'';if(page){if(seen.has(page))throw Error('Repeated Drive change cursor');seen.add(page);}
   }while(page);
   if(!next)throw Error('Drive did not confirm final cursor');
   held();
   this.local.transaction(()=>{db.prepare("INSERT OR REPLACE INTO drive_meta VALUES('cursor',?)").run(next!);db.prepare("INSERT OR REPLACE INTO drive_meta VALUES('last_sync',?)").run(new Date().toISOString());});
   return this.status();
  }catch(error){
   if(error instanceof DriveCursorExpiredError){held();db.prepare("DELETE FROM drive_meta WHERE key='cursor'").run();}
   throw error;
  }finally{clearInterval(heartbeat);db.prepare('DELETE FROM drive_sync_lease WHERE owner=?').run(lease);}
 }
}
