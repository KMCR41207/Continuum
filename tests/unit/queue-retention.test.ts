import {it,expect,vi} from 'vitest';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';import {join} from 'node:path';import {randomUUID} from 'node:crypto';
import {projectSync} from '../../server/projectSync';import {DriveCache} from '../../server/driveCache';
import type {CliContext} from '../../server/cli';
it('F06: CLI expires seven-day checkpoints before replay and offers destination-scoped manual clearing',async()=>{
 const root=await mkdtemp(join(tmpdir(),'continuum-retention-'));const p=randomUUID(),log:string[]=[],sent:string[]=[];
 const ctx={cwd:root,home:root,env:{CONTINUUM_TOKEN:'ctm_'+'a'.repeat(64),CONTINUUM_API_URL:'http://127.0.0.1:1'},log:(s:string)=>log.push(s),call:async(op:string)=>{
  if(op==='start_session')return {persisted:true};sent.push(op);throw Error('offline');
 }} as unknown as CliContext;
 try{
  await writeFile(join(root,'CONTINUUM.md'),`project: ${p}`);await writeFile(join(root,'progress.json'),JSON.stringify({summary:'disposable'}));
  await expect(projectSync(['publish','progress.json'],ctx)).rejects.toThrow('offline');sent.length=0;
  const now=Date.now();vi.spyOn(Date,'now').mockReturnValue(now+7*86400000+1000);
  await projectSync(['flush'],ctx);expect(sent).toEqual([]);expect(log.join(' ')).toMatch(/expired/i);
  vi.restoreAllMocks();await expect(projectSync(['clear-queue'],ctx)).rejects.toThrow(/approve/);
  expect(await projectSync(['clear-queue','--approve'],ctx)).toMatchObject({cleared:true,pending_local:0});
 }finally{vi.restoreAllMocks();await rm(root,{recursive:true,force:true});}
});
it('F06: Drive expires pending transfers, preserves stored memory and provides a visible notice',async()=>{
 const root=await mkdtemp(join(tmpdir(),'continuum-drive-retention-'));const cache=new DriveCache(join(root,'cache.sqlite'),'fixture-account');
 try{
  const pid=randomUUID(),token='a'.repeat(64);cache.attach(pid,'Disposable',token);
  cache.execute(token,'save_memory',{content:'Saved memory must remain'});
  const row=cache.local.database.prepare('SELECT event_id,envelope FROM drive_events').get()!;
  const body=JSON.parse(String(row.envelope));body.created_at=new Date(Date.now()-7*86400000-1000).toISOString();
  cache.local.database.prepare('UPDATE drive_events SET envelope=? WHERE event_id=?').run(JSON.stringify(body),String(row.event_id));
  const status=cache.status();expect(status.pending).toBe(0);expect(status).toHaveProperty('queue_notice');
  expect(cache.local.database.prepare("SELECT count(*) n FROM records WHERE kind='memory'").get()!.n).toBe(1);
  cache.execute(token,'save_preferences',{preferences:{theme:'light'}});
  cache.clearQueue();expect(cache.status().pending).toBe(0);
 }finally{cache.close();await rm(root,{recursive:true,force:true});}
});
