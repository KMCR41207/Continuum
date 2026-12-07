import {afterEach,expect,it} from 'vitest';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {DriveCache} from '../../server/driveCache';
import {DriveCursorExpiredError} from '../../server/driveTransport';
const dirs:string[]=[],stores:DriveCache[]=[];
afterEach(()=>{for(const s of stores.splice(0))s.close();for(const d of dirs.splice(0))rmSync(d,{recursive:true,force:true});});
function cache(account='qa-account'){
 const dir=mkdtempSync(join(tmpdir(),'continuum-drive-'));dirs.push(dir);
 const path=join(dir,'cache.sqlite'),s=new DriveCache(path,account);stores.push(s);return {s,path};
}
function cloud(){
 const files=new Map<string,any>();let sequence=0;
 return {files,allocateId:async()=>`file-${++sequence}`,upload:async(id:string,event:Record<string,unknown>)=>{files.set(id,structuredClone(event));return {file_id:id,persisted:true};},startCursor:async()=>'initial',list:async(page?:string)=>({files:[...files.keys()].slice(page?1:0,page?undefined:1).map(id=>({id,appProperties:{continuum:'event-v1'}})),...(!page&&files.size>1?{nextPageToken:'second'}:{})}),changes:async(_cursor:string)=>({changes:[],newStartPageToken:'current'}),download:async(id:string)=>structuredClone(files.get(id))};
}
it('retains offline events across restart, keeps stable upload IDs and imports every page without duplicates',async()=>{
 const {s,path}=cache(),project_id=randomUUID(),token='a'.repeat(64);s.attach(project_id,'QA',token);
 const first=s.execute(token,'capture_conversation',{conversation:{title:'QA',platform:'chatgpt',metadata:{source_url:'https://chatgpt.com/c/qa'},messages:[{role:'user',content:'Hello'}]}}) as any;
 s.execute(token,'capture_conversation',{conversation:{title:'QA',platform:'chatgpt',metadata:{source_url:'https://chatgpt.com/c/qa'},messages:[{role:'user',content:'Hello'}]}});
 expect(s.status().pending).toBe(1);
 s.execute(token,'save_preferences',{preferences:{language:'en'}});
 const remote=cloud();await expect(s.sync({...remote,upload:async()=>{throw Error('offline');}})).rejects.toThrow('offline');
 const allocated=s.local.database.prepare('SELECT file_id FROM drive_events WHERE file_id IS NOT NULL').get()!.file_id;
 s.close();stores.splice(stores.indexOf(s),1);
 const restarted=new DriveCache(path,'qa-account');stores.push(restarted);
 restarted.local.database.prepare('UPDATE drive_events SET next_attempt=0').run();
 await restarted.sync(remote);expect(remote.files.has(String(allocated))).toBe(true);expect(restarted.status().pending).toBe(0);
 const peer=cache().s;peer.attach(project_id,'QA',token);await peer.sync(remote);
 expect(peer.execute(token,'search_conversations',{})).toHaveLength(1);
 expect(peer.execute(token,'get_conversation',{id:first.id})).toMatchObject({title:'QA'});
 expect(peer.execute(token,'get_preferences',{})).toMatchObject({language:'en'});
 peer.local.database.prepare("DELETE FROM drive_meta WHERE key='cursor'").run();await peer.sync(remote);
 expect(peer.local.database.prepare('SELECT count(*) AS n FROM drive_events').get()!.n).toBe(2);
});
it('merges concurrent record heads deterministically, retains both versions and clears sequential conflicts',async()=>{
 const a=cache().s,b=cache().s,remote=cloud(),project_id=randomUUID(),token='a'.repeat(64);
 a.attach(project_id,'QA',token);b.attach(project_id,'QA',token);
 a.execute(token,'save_preferences',{preferences:{language:'en'}});await a.sync(remote);await b.sync(remote);
 a.execute(token,'save_preferences',{preferences:{language:'fr'}});b.execute(token,'save_preferences',{preferences:{language:'de'}});
 await a.sync(remote);await b.sync(remote);
 // Replay the complete immutable event listing in different cache histories.
 for(const s of [a,b]){s.local.database.prepare("DELETE FROM drive_meta WHERE key='cursor'").run();await s.sync(remote);}
 const left=a.execute(token,'get_preferences',{}) as any,right=b.execute(token,'get_preferences',{}) as any;
 expect(left.language).toBe(right.language);expect(left.conflict_versions).toHaveLength(2);expect(a.status().conflicts).toBe(1);
 a.execute(token,'save_preferences',{preferences:{language:'es'}});expect(a.status().conflicts).toBe(0);
 await a.sync(remote);b.local.database.prepare("DELETE FROM drive_meta WHERE key='cursor'").run();await b.sync(remote);
 expect(b.execute(token,'get_preferences',{})).toMatchObject({language:'es'});expect(b.status().conflicts).toBe(0);
});
it('denies other accounts, project scopes and revoked credentials without advancing the cursor',async()=>{
 const a=cache().s,b=cache('other-account').s,remote=cloud(),project_id=randomUUID(),token='a'.repeat(64);
 a.attach(project_id,'QA',token);a.execute(token,'save_preferences',{preferences:{theme:'light'}});await a.sync(remote);
 await expect(b.sync(remote)).rejects.toThrow(/account mismatch/);
 expect(b.local.database.prepare("SELECT value FROM drive_meta WHERE key='cursor'").get()).toBeUndefined();
 expect(()=>a.execute(token,'get_project_state',{project_id:randomUUID()})).toThrow(/access/);
 a.local.revoke(token);expect(()=>a.execute(token,'save_preferences',{preferences:{theme:'dark'}})).toThrow(/revoked/);
 expect(a.status().pending).toBe(0);
});
it('replicates all five synchronization operations with cache-local revisions and duplicate prevention',async()=>{
 const a=cache().s,b=cache().s,remote=cloud(),project_id=randomUUID(),session_id=randomUUID(),token='a'.repeat(64);
 a.attach(project_id,'QA',token);b.attach(project_id,'QA',token);
 a.execute(token,'start_session',{project_id,session_id});
 const args={project_id,session_id,base_revision:0,idempotency_key:randomUUID(),progress:{summary:'Progress'}};
 expect(a.execute(token,'publish_progress',args)).toMatchObject({persisted:true,cloud_persisted:false,pending_remote:true,revision:1});
 a.execute(token,'publish_progress',args);
 a.execute(token,'end_session',{...args,base_revision:1,idempotency_key:randomUUID(),status:'completed'});
 await a.sync(remote);await b.sync(remote);
 expect(b.execute(token,'get_project_state',{project_id})).toMatchObject({revision:2,revision_scope:'local-cache'});
 expect(b.execute(token,'get_project_updates',{project_id,after_revision:0})).toMatchObject({revision:2});
 expect(remote.files.size).toBe(3);
});
it('keeps the last confirmed cursor when a later change page fails',async()=>{
 const s=cache().s,remote=cloud();await s.sync(remote);
 let pages=0;
 await expect(s.sync({...remote,changes:async()=>{if(++pages===1)return {changes:[],nextPageToken:'next'};throw Error('offline page');}})).rejects.toThrow('offline page');
 expect(s.local.database.prepare("SELECT value FROM drive_meta WHERE key='cursor'").get()!.value).toBe('current');
 await s.sync(remote);expect(s.status().pending).toBe(0);
});
it('rescans immutable events on the next attempt after a Drive cursor expires',async()=>{
 const s=cache().s,remote=cloud();await s.sync(remote);
 await expect(s.sync({...remote,changes:async()=>{throw new DriveCursorExpiredError('expired');}})).rejects.toThrow('expired');
 expect(s.local.database.prepare("SELECT value FROM drive_meta WHERE key='cursor'").get()).toBeUndefined();
 await s.sync(remote);expect(s.local.database.prepare("SELECT value FROM drive_meta WHERE key='cursor'").get()!.value).toBe('current');
});
it('preserves replicated tombstones and rejects malformed remote files transactionally',async()=>{
 const a=cache().s,b=cache().s,remote=cloud(),project_id=randomUUID(),token='a'.repeat(64);
 a.attach(project_id,'QA',token);b.attach(project_id,'QA',token);
 const file=a.execute(token,'save_project_file',{name:'qa.txt',base64:Buffer.from('Safe').toString('base64')}) as any;
 await a.sync(remote);await b.sync(remote);
 a.execute(token,'delete_record',{id:file.id});await a.sync(remote);
 b.local.database.prepare("DELETE FROM drive_meta WHERE key='cursor'").run();await b.sync(remote);
 expect(()=>b.execute(token,'get_project_file',{id:file.id})).toThrow(/unavailable/);
 const original=[...remote.files.values()][0],bad={...structuredClone(original),event_id:randomUUID(),record:{...original.record,id:randomUUID(),body:JSON.stringify({name:'../escape',base64:'',size:0})}};
 remote.files.set('malformed',bad);b.local.database.prepare("DELETE FROM drive_meta WHERE key='cursor'").run();
 await expect(b.sync(remote)).rejects.toThrow(/Invalid remote file/);
 expect(b.local.database.prepare('SELECT 1 FROM drive_events WHERE event_id=?').get(bad.event_id)).toBeUndefined();
});
it('atomically retains independent native-process progress and outbox events',async()=>{
 const {s,path}=cache(),project_id=randomUUID(),token='a'.repeat(64);s.attach(project_id,'QA',token);
 const script=`import {DriveCache} from ${JSON.stringify(new URL('../../server/driveCache.ts',import.meta.url).href)};
 const c=new DriveCache(process.argv[1],'qa-account');try {const token=process.argv[2],project_id=process.argv[3],session_id=process.argv[4];c.execute(token,'start_session',{project_id,session_id});console.log(JSON.stringify(c.execute(token,'publish_progress',{project_id,session_id,base_revision:0,idempotency_key:process.argv[5],progress:{summary:'Independent native process'}})));} finally{c.close();}`;
 const results=await Promise.all([0,1].map(()=>promisify(execFile)(process.execPath,['--input-type=module','--eval',script,path,token,project_id,randomUUID(),randomUUID()],{windowsHide:true})));
 expect(results.map(x=>JSON.parse(x.stdout).revision).sort()).toEqual([1,2]);
 expect(s.status().pending).toBe(4);
 expect(s.local.database.prepare('SELECT count(DISTINCT lamport) AS n FROM drive_events').get()!.n).toBe(4);
});
it('merges the same conversation captured independently by two offline devices without identity collisions',async()=>{
 const a=cache().s,b=cache().s,remote=cloud(),project_id=randomUUID(),token='a'.repeat(64);
 a.attach(project_id,'QA',token);b.attach(project_id,'QA',token);
 const conversation={title:'Shared source',platform:'chatgpt',metadata:{source_url:'https://chatgpt.com/c/shared-source'},messages:[{role:'user',content:'Start'}]};
 const first=a.execute(token,'capture_conversation',{conversation}) as any;
 const second=b.execute(token,'capture_conversation',{conversation:{...conversation,messages:[...conversation.messages,{role:'assistant',content:'Continued offline'}]}}) as any;
 expect(first.id).toBe(second.id);
 await a.sync(remote);await b.sync(remote);a.local.database.prepare("DELETE FROM drive_meta WHERE key='cursor'").run();await a.sync(remote);
 expect(a.execute(token,'search_conversations',{})).toHaveLength(1);expect(b.execute(token,'search_conversations',{})).toHaveLength(1);
 const left=a.execute(token,'get_conversation',{id:first.id}) as any,right=b.execute(token,'get_conversation',{id:first.id}) as any;
 expect(left.messages).toEqual(right.messages);expect(left.conflict_versions).toHaveLength(2);
});
it('owner memory approval and rejection replicate while agent writes cannot approve themselves',async()=>{
 const a=cache().s,b=cache().s,remote=cloud(),project=randomUUID(),token='a'.repeat(64);a.attach(project,'Review',token);b.attach(project,'Review',token);
 const memory=a.execute(token,'save_memory',{content:'Owner-reviewed context'}) as any;
 expect(a.execute(token,'search_memory',{})).toHaveLength(0);
 expect(()=>a.execute(token,'review_memory',{project_id:project,id:memory.id,status:'approved'})).toThrow();
 a.reviewMemory(token,project,memory.id,'approved');await a.sync(remote);await b.sync(remote);
 expect(b.execute(token,'search_memory',{})).toEqual([expect.objectContaining({id:memory.id,status:'approved'})]);
 a.reviewMemory(token,project,memory.id,'rejected');await a.sync(remote);
 b.local.database.prepare("DELETE FROM drive_meta WHERE key='cursor'").run();await b.sync(remote);
 expect(b.execute(token,'search_memory',{})).toHaveLength(0);
 expect(()=>a.reviewMemory(token,randomUUID(),memory.id,'approved')).toThrow(/access/i);
});
