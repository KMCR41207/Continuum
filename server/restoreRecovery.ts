import {createHash,randomBytes} from 'node:crypto';
import {existsSync,mkdirSync,readFileSync,writeFileSync,unlinkSync} from 'node:fs';
import {join} from 'node:path';
import {LocalStorage,localStoragePath} from './localStorage.ts';
import {inspectLocalBackup,restoreLocalBackup} from './localRestore.ts';
import {bindStorage,readBinding,type StorageBinding} from './storageBindings.ts';

function journalPath(home:string,project:string){
 if(!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(project))throw Error('Invalid project UUID');
 return join(home,'.continuum','restores',project+'.json');
}
function fingerprint(raw:unknown){
 const backup=inspectLocalBackup(raw);
 // The exported record order is not part of a logical backup identity.
 const canonical={...backup,records:[...backup.records].sort((a,b)=>a.id.localeCompare(b.id))};
 return createHash('sha256').update(JSON.stringify(canonical)).digest('hex');
}
type Binder=(home:string,project:string,binding:StorageBinding)=>void;
/** A private metadata-only journal bridges SQLite commit and credential-file creation. */
export function restoreWithRecovery(home:string,raw:unknown,bind:Binder=bindStorage){
 const backup=inspectLocalBackup(raw),project=backup.project.id,path=journalPath(home,project);
 if(readBinding(home,project))throw Error('Project has existing canonical storage; restore into a clean runtime');
 if(existsSync(path))throw Error(`An unfinished restore exists. Use storage recover-restore --project ${project} --approve`);
 const storage=new LocalStorage(localStoragePath(home));
 try{
  if(storage.database.prepare('SELECT 1 FROM projects WHERE id=?').get(project))throw Error('Project already exists; restore into a clean local runtime');
  mkdirSync(join(home,'.continuum','restores'),{recursive:true,mode:0o700});
  writeFileSync(path,JSON.stringify({project_id:project,fingerprint:fingerprint(raw),started_at:new Date().toISOString()}),{mode:0o600,flag:'wx'});
  const token='ctm_'+randomBytes(32).toString('hex');
  let result;
  try{result=restoreLocalBackup(storage,raw,token);}catch(error){unlinkSync(path);throw error;}
  // Leave the journal if binding fails, including an interruption after the DB commit.
  bind(home,project,{provider:'local',token});unlinkSync(path);return result;
 }finally{storage.close();}
}
export async function recoverLocalRestore(home:string,project:string,bind:Binder=bindStorage){
 const path=journalPath(home,project);
 if(!existsSync(path))throw Error('No unfinished restore journal exists');
 const journal=JSON.parse(readFileSync(path,'utf8'));
 if(journal.project_id!==project||!/^[a-f0-9]{64}$/.test(journal.fingerprint))throw Error('Invalid restore journal');
 const storage=new LocalStorage(localStoragePath(home));
 try{
  if(fingerprint(storage.exportProject(project))!==journal.fingerprint)throw Error('Restored data changed; recovery requires manual review');
  const previous=readBinding(home,project);
  if(previous){
   if(previous.provider!=='local')throw Error('Existing provider binding must not be overwritten');
   await storage.call(previous.token)('get_project_state',{project_id:project});
   unlinkSync(path);return {recovered:true,project_id:project,existing_binding_preserved:true};
  }
  const token='ctm_'+randomBytes(32).toString('hex');
  storage.transaction(()=>{
   storage.database.prepare('UPDATE credentials SET revoked=1 WHERE project_id=?').run(project);
   storage.grant(project,token);
   bind(home,project,{provider:'local',token});
  });
  unlinkSync(path);return {recovered:true,project_id:project,credentials_rotated:true};
 }finally{storage.close();}
}
