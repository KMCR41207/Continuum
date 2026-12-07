import {it,expect} from 'vitest';import {mkdtemp,rm,mkdir,writeFile,readFile} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';import {randomUUID} from 'node:crypto';
import {LocalStorage} from '../../server/localStorage';import {DriveCache} from '../../server/driveCache';
it('F06: local disconnect revokes the credential but never deletes stored records',async()=>{
 const root=await mkdtemp(join(tmpdir(),'continuum-privacy-')),s=new LocalStorage(join(root,'data.sqlite')),token='a'.repeat(64);
 try{const project=s.createProject('Disposable',token);s.invoke(token,'save_memory',{content:'Keep me'});
  expect(s.invoke(token,'disconnect')).toMatchObject({revoked:true});
  expect(()=>s.invoke(token,'status')).toThrow(/revoked/);expect(s.database.prepare('SELECT count(*) n FROM records').get()!.n).toBe(1);
 }finally{s.close();await rm(root,{recursive:true,force:true});}
});
it('F06: Drive erasure can inspect disconnected metadata while gateways remain blocked',async()=>{
 const {bindStorage,readBinding}=await import('../../server/storageBindings');const {forgetDriveProfile}=await import('../../server/storagePrivacy');
 const root=await mkdtemp(join(tmpdir(),'continuum-drive-disconnect-')),project=randomUUID(),token='ctm_'+'a'.repeat(64);
 try{bindStorage(root,project,{provider:'drive',token,drive_profile:'qa',drive_account:'account'});await forgetDriveProfile(root,'qa','account');
  expect(()=>readBinding(root,project)).toThrow(/disconnected/);
  expect(readBinding(root,project,true)).toMatchObject({provider:'drive',token:'',drive_profile:'qa',drive_account:'account'});
 }finally{await rm(root,{recursive:true,force:true});}
});
it('F06: the local filesystem owner can explicitly erase a project after disconnect without reactivating credentials',async()=>{
 const {localStoragePath}=await import('../../server/localStorage');const {bindStorage}=await import('../../server/storageBindings');const {forgetDestination}=await import('../../server/storagePrivacy');const {runCommand}=await import('../../server/cli');
 const root=await mkdtemp(join(tmpdir(),'continuum-erasure-after-disconnect-')),s=new LocalStorage(localStoragePath(root)),token='ctm_'+'a'.repeat(64);
 try{const project=s.createProject('Disposable',token);bindStorage(root,project,{provider:'local',token});s.revoke(token);await forgetDestination(root,token,{CONTINUUM_STORAGE_PROVIDER:'local'});
  expect(await runCommand(['storage','erase','--project',project,'--confirm',project,'--approve'],{home:root,cwd:root,env:{},call:async()=>{throw Error('No gateway access permitted');}})).toMatchObject({erased:true});
  expect(()=>s.exportProject(project)).toThrow();
 }finally{s.close();await rm(root,{recursive:true,force:true});}
});
it('F06: destination cleanup clears matching pending state and stored credentials, preserving other destinations',async()=>{
 const {forgetDestination,destinationFingerprint}=await import('../../server/storagePrivacy');const {readBinding,bindStorage}=await import('../../server/storageBindings');
 const root=await mkdtemp(join(tmpdir(),'continuum-disconnect-')),p=randomUUID(),token='ctm_'+'a'.repeat(64),env={CONTINUUM_STORAGE_PROVIDER:'local'};
 try{
  bindStorage(root,p,{provider:'local',token});
  for(const [key,destination] of [['a',destinationFingerprint(env,token)],['b','other']]){
    const dir=join(root,'.continuum','sync',key.repeat(64));await mkdir(dir,{recursive:true});await writeFile(join(dir,'state.json'),JSON.stringify({destination,pending:[{summary:'Disposable'}]}));
  }
  await forgetDestination(root,token,env);
  expect(JSON.parse(await readFile(join(root,'.continuum','sync','a'.repeat(64),'state.json'),'utf8')).pending).toEqual([]);
  expect(JSON.parse(await readFile(join(root,'.continuum','sync','b'.repeat(64),'state.json'),'utf8')).pending).toHaveLength(1);
  expect((await readFile(join(root,'.continuum','projects',p+'.json'),'utf8')).includes(token)).toBe(false);
  expect(()=>readBinding(root,p)).toThrow(/disconnected/);
 }finally{await rm(root,{recursive:true,force:true});}
});
it('F06: confirmed local and Drive erasure delete only the selected scope and deny missing confirmation',async()=>{
 const {eraseLocalProject,eraseDriveProject}=await import('../../server/storagePrivacy');
 const root=await mkdtemp(join(tmpdir(),'continuum-erase-')),s=new LocalStorage(join(root,'data.sqlite')),cache=new DriveCache(join(root,'drive.sqlite'),'fixture-account');
 try{
  const token='a'.repeat(64),p=s.createProject('Selected',token),other=s.createProject('Other','b'.repeat(64));s.invoke(token,'save_memory',{content:'Disposable memory'});
  expect(()=>eraseLocalProject(s,p,'wrong')).toThrow(/confirm/i);expect(s.exportProject(p).records).toHaveLength(1);
  eraseLocalProject(s,p,p);expect(()=>s.exportProject(p)).toThrow();expect(s.exportProject(other)).toBeTruthy();
  const dp=randomUUID();cache.attach(dp,'Selected',token);cache.execute(token,'save_memory',{content:'Disposable Drive memory'});
  const files=new Map([['selected',{account_id:'fixture-account',project_id:dp}],['other',{account_id:'fixture-account',project_id:randomUUID()}]]),deleted:string[]=[];
  const transport={list:async()=>({files:[...files.keys()].map(id=>({id}))}),download:async(id:string)=>files.get(id),delete:async(id:string)=>{deleted.push(id);files.delete(id);}};
  await expect(eraseDriveProject(cache,transport,dp,'wrong')).rejects.toThrow(/confirm/i);expect(deleted).toEqual([]);
  await eraseDriveProject(cache,transport,dp,dp);expect(deleted).toEqual(['selected']);expect(files.has('other')).toBe(true);expect(()=>cache.local.exportProject(dp)).toThrow();
 }finally{s.close();cache.close();await rm(root,{recursive:true,force:true});}
});
