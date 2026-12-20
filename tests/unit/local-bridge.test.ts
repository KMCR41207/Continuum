import {it,expect} from 'vitest';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';import {tmpdir} from 'node:os';
import {LocalStorage} from '../../server/localStorage';
import {startLocalBridge} from '../../server/localBridge';
import {request} from 'node:http';
it('pairs once and rejects wrong hosts origins auth arbitrary files and revoked clients',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'continuum-bridge-')),path=join(dir,'db.sqlite'),owner='a'.repeat(64),s=new LocalStorage(path),project=s.createProject('Bridge',owner),origin='https://continuum-omega-gold.vercel.app';
 const b=await startLocalBridge({path,project,ownerToken:owner,origin,port:0,permissions:{retrieval:true,capture:true,writing:false}});
 try{
 const post=(route:string,body:unknown,headers:Record<string,string>={})=>fetch(b.url+route,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',...headers},body:JSON.stringify(body)});
 expect(await (await post('/api/v1/discover',{})).json()).toEqual({available:true,provider:'local'});
 expect((await post('/api/v1/discover',{}, {Origin:'https://evil.example'})).status).toBe(403);
 expect((await post('/api/v1/agent/status',{})).status).toBe(401);
 expect((await post('/api/v1/pair',{code:b.pairCode},{Origin:'https://evil.example'})).status).toBe(403);
 expect((await post('/api/v1/pair',{code:'wrong'})).status).toBe(401);
 expect((await post('/api/v1/pair',{code:b.pairCode,provider:'drive'})).status).toBe(409);
 const paired=await post('/api/v1/pair',{code:b.pairCode,provider:'local'});expect(paired.status).toBe(200);const {token}=await paired.json() as any;
 expect((await post('/api/v1/pair',{code:b.pairCode})).status).toBe(401);
 const auth={Authorization:`Bearer ${token}`};
 expect((await post('/api/v1/agent/workspace_read',{table:'credentials'},auth)).status).toBe(400);
 expect((await post('/api/v1/agent/workspace_read',{table:'projects',project_id:crypto.randomUUID()},auth)).status).toBe(400);
 expect(await (await post('/api/v1/agent/workspace_read',{table:'projects'},auth)).json()).toEqual([expect.objectContaining({id:project})]);
 expect((await post('/api/v1/agent/export_project',{},auth)).status).toBe(400);
 expect((await post('/api/v1/agent/review_queue',{},auth)).status).toBe(400);
 expect((await post('/api/v1/agent/erase_project',{confirmation:project},auth)).status).toBe(400);
 expect((await post('/api/v1/agent/clear_drive_queue',{confirmation:project},auth)).status).toBe(400);
 expect((await post('/api/v1/agent/export_native',{},auth)).status).toBe(400);
 expect(await (await post('/api/v1/agent/status',{},auth)).json()).toMatchObject({provider:'local',connected:true});
 expect((await post('/api/v1/agent/save_memory',{content:'No write'},auth)).status).toBe(400);
 const wrongHost=await new Promise<number>((resolve,reject)=>{const r=request(b.url+'/api/v1/agent/get_project_state',{method:'POST',headers:{Host:'evil.example',Origin:origin,...auth,'Content-Type':'application/json'}},res=>{res.resume();resolve(res.statusCode!);});r.on('error',reject);r.end(JSON.stringify({project_id:project}));});
 expect(wrongHost).toBe(403);
 expect((await post('/api/v1/agent/read_file',{path:'C:/private'},auth)).status).toBe(404);
 const captured=await post('/api/v1/agent/capture_conversation',{project_id:project,conversation:{title:'Bridge',platform:'test',messages:[{role:'user',content:'Hello'}]}},auth);
 expect(captured.status).toBe(200);expect(await captured.json()).toMatchObject({persisted:true});
 s.revoke(token);expect((await post('/api/v1/agent/status',{},auth)).status).toBe(400);
 }finally{await new Promise<void>((resolve,reject)=>b.server.close(e=>e?reject(e):resolve()));s.close();rmSync(dir,{recursive:true,force:true});}
});
it('separately approved erasure requires exact confirmation and preserves other projects',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'continuum-erase-bridge-')),path=join(dir,'db.sqlite'),s=new LocalStorage(path),owner='a'.repeat(64),project=s.createProject('Erase',owner),other=s.createProject('Keep','b'.repeat(64));
 let called=0;const bridge=await startLocalBridge({path,project,ownerToken:owner,origin:'https://fixture.example',port:0,permissions:{retrieval:true,capture:false,writing:false,erase:true},erase:async confirmation=>{called++;return (await import('../../server/storagePrivacy')).eraseLocalProject(s,project,confirmation);}});
 try{
 const post=(op:string,body:any,token?:string)=>fetch(bridge.url+op,{method:'POST',headers:{Origin:'https://fixture.example','Content-Type':'application/json',...(token?{Authorization:`Bearer ${token}`}:{})},body:JSON.stringify(body)});
 const paired=await (await post('/api/v1/pair',{code:bridge.pairCode})).json();expect(paired.permissions.erase).toBe(true);
 expect((await post('/api/v1/agent/erase_project',{confirmation:other},paired.token)).status).toBe(400);expect(called).toBe(0);
 expect(await (await post('/api/v1/agent/erase_project',{confirmation:project},paired.token)).json()).toMatchObject({erased:true,scope:project});expect(called).toBe(1);
 expect(s.database.prepare('SELECT 1 FROM projects WHERE id=?').get(other)).toBeTruthy();expect(s.database.prepare('SELECT 1 FROM projects WHERE id=?').get(project)).toBeUndefined();
 expect((await post('/api/v1/agent/workspace_read',{table:'projects'},paired.token)).status).toBe(403);
 }finally{await new Promise<void>(resolve=>bridge.server.close(()=>resolve()));s.close();rmSync(dir,{recursive:true,force:true});}
});
it('approved Drive browser bridge routes capture to the Drive outbox and gates owner review separately',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'continuum-drive-bridge-'));const {DriveCache}=await import('../../server/driveCache');const cache=new DriveCache(join(dir,'cache.sqlite'),'fixture');const owner='a'.repeat(64),project=crypto.randomUUID();cache.attach(project,'Drive',owner);
 const bridge=await startLocalBridge({path:join(dir,'cache.sqlite'),project,ownerToken:owner,origin:'https://website.example',port:0,provider:'drive',permissions:{retrieval:true,writing:true,capture:true,review:true,backup:true},nativeBackup:async()=>cache.exportBackup(project),call:token=>async(op,args)=>cache.execute(token,op,args),review:async(id,status)=>cache.reviewMemory(owner,project,id,status)});
 try{
  const post=(op:string,body:any,token?:string)=>fetch(bridge.url+op,{method:'POST',headers:{Origin:'https://website.example','Content-Type':'application/json',...(token?{Authorization:`Bearer ${token}`}:{})},body:JSON.stringify(body)});
  const paired=await (await post('/api/v1/pair',{code:bridge.pairCode})).json();expect(paired.provider).toBe('drive');
  const saved=await (await post('/api/v1/agent/save_memory',{content:'Reviewed by owner'},paired.token)).json();
  expect(await (await post('/api/v1/agent/search_memory',{},paired.token)).json()).toHaveLength(0);
  expect(await (await post('/api/v1/agent/review_queue',{},paired.token)).json()).toHaveLength(1);
  expect((await post('/api/v1/agent/review_memory',{id:saved.id,status:'approved',project_id:crypto.randomUUID()},paired.token)).status).toBe(400);
  expect((await post('/api/v1/agent/review_memory',{id:saved.id,status:'approved'},paired.token)).status).toBe(200);
  expect(await (await post('/api/v1/agent/search_memory',{},paired.token)).json()).toHaveLength(1);
  expect(cache.status().pending).toBe(2);
  const backup=await (await post('/api/v1/agent/export_native',{},paired.token)).json();expect(backup).toMatchObject({provider:'drive',project:{id:project}});expect(backup.events).toHaveLength(2);expect(JSON.stringify(backup)).not.toContain(paired.token);
 }finally{await new Promise<void>(resolve=>bridge.server.close(()=>resolve()));cache.close();rmSync(dir,{recursive:true,force:true});}
});
it('clears only a separately approved Drive project queue after confirmation and an active upload has finished',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'continuum-drive-queue-')),path=join(dir,'cache.sqlite');
 const {DriveCache}=await import('../../server/driveCache');
 const cache=new DriveCache(path,'fixture'),project=crypto.randomUUID(),other=crypto.randomUUID(),owner='a'.repeat(64);
 cache.attach(project,'Selected',owner);
 cache.attach(other,'Keep','b'.repeat(64));
 cache.execute(owner,'save_preferences',{preferences:{language:'en'}});
 cache.execute('b'.repeat(64),'save_preferences',{preferences:{language:'es'}});
 const origin='https://website.example';
 const bridge=await startLocalBridge({path,project,ownerToken:owner,origin,port:0,provider:'drive',permissions:{retrieval:true,writing:false,capture:false,clearQueue:true},clearQueue:()=>cache.clearQueue(project)});
 try{
  const post=(path:string,body:unknown,token?:string)=>fetch(bridge.url+path,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',...(token?{Authorization:`Bearer ${token}`}:{})},body:JSON.stringify(body)});
  const {token,permissions}=await (await post('/api/v1/pair',{code:bridge.pairCode,provider:'drive'})).json();
  expect(permissions.clearQueue).toBe(true);
  const clear=(confirmation:string)=>post('/api/v1/agent/clear_drive_queue',{confirmation},token);
  expect((await clear(other)).status).toBe(400);
  cache.local.database.prepare('INSERT INTO drive_sync_lease VALUES(1,?,?)').run('in-flight',Date.now()+10000);
  expect((await clear(project)).status).toBe(400);
  expect(cache.status().pending).toBe(2);
  cache.local.database.prepare('DELETE FROM drive_sync_lease WHERE owner=?').run('in-flight');
  const result=await clear(project);
  expect(result.status).toBe(200);
  expect(await result.json()).toEqual({project_id:project,cleared:1,pending:0});
  expect(cache.status().pending).toBe(1);
  expect(cache.execute(owner,'get_preferences',{})).toMatchObject({language:'en'});
  cache.local.revoke(token);
  expect((await clear(project)).status).toBe(400);
 }finally{await new Promise<void>(resolve=>bridge.server.close(()=>resolve()));cache.close();rmSync(dir,{recursive:true,force:true});}
});
