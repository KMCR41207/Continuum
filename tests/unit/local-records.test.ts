import { it,expect } from 'vitest';
import { mkdtempSync,rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { LocalStorage } from '../../server/localStorage';
it('captures stable conversations, appends without duplication and preserves tombstones',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'continuum-records-')),s=new LocalStorage(join(dir,'db.sqlite'));
 try {
  const token='a'.repeat(64),project_id=s.createProject('Records',token),call=s.call(token);
  const conversation={title:'QA',platform:'chatgpt',metadata:{source_url:'https://chatgpt.com/c/'+randomUUID()},messages:[{role:'user',content:'First'}]};
  const first=await call('capture_conversation',{project_id,conversation}) as any;
  expect(await call('capture_conversation',{project_id,conversation})).toMatchObject({id:first.id,duplicate:true});
  const second=await call('capture_conversation',{project_id,conversation:{...conversation,messages:[...conversation.messages,{role:'assistant',content:'Second'}]}}) as any;
  expect(second.id).toBe(first.id);expect(second.version).toBe(2);
  expect(await call('capture_conversation',{project_id,conversation})).toMatchObject({stale:true});
  expect((await call('get_conversation',{id:first.id}) as any).messages).toHaveLength(2);
  await call('delete_record',{id:first.id});
  await expect(call('capture_conversation',{project_id,conversation})).rejects.toThrow(/deleted/);
 }finally{s.close();rmSync(dir,{recursive:true,force:true});}
});
it('requires independent permissions and human approval for retrieval',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'continuum-permissions-')),s=new LocalStorage(join(dir,'db.sqlite'));
 try{
 const owner='a'.repeat(64),reader='b'.repeat(64),writer='c'.repeat(64),project_id=s.createProject('Permissions',owner);
 s.grant(project_id,reader,{retrieval:true,writing:false,capture:false});
 s.grant(project_id,writer,{retrieval:false,writing:true,capture:false});
 const write=s.call(writer),read=s.call(reader),call=s.call(owner);
 const memory=await write('save_memory',{content:'Use PostgreSQL',project_id}) as any;
 expect(await read('search_memory',{project_id})).toEqual([]);
 await expect(read('save_memory',{project_id,content:'No'})).rejects.toThrow(/Permission/);
 await expect(write('get_project_state',{project_id})).rejects.toThrow(/Retrieval/);
 s.approveMemory(project_id,memory.id);
 expect((await read('recall_memory',{id:memory.id}) as any).status).toBe('approved');
 await write('update_memory',{id:memory.id,content:'Use SQLite',version:2});
 await expect(read('recall_memory',{id:memory.id})).rejects.toThrow(/approved/);
 const file=await call('save_project_file',{name:'notes.txt',base64:Buffer.from('Hello').toString('base64')}) as any;
 expect(await read('get_project_file',{id:file.id})).toMatchObject({name:'notes.txt',size:5});
 await expect(call('save_project_file',{name:'../secret',base64:''})).rejects.toThrow(/Invalid file/);
 await call('save_preferences',{preferences:{language:'en'}});
 expect(await read('get_preferences')).toMatchObject({language:'en'});
 const other=s.createProject('Other','d'.repeat(64));
 await expect(read('get_project_file',{project_id:other,id:file.id})).rejects.toThrow(/access/);
 }finally{s.close();rmSync(dir,{recursive:true,force:true});}
});
