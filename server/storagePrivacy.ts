import type {LocalStorage} from './localStorage.ts';
import type {DriveCache} from './driveCache.ts';
import type {DriveFile} from './driveTransport.ts';
import {createHash} from 'node:crypto';
import {readdir,readFile,writeFile,unlink} from 'node:fs/promises';
import {join} from 'node:path';
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
export function destinationFingerprint(env:NodeJS.ProcessEnv,token:string){return createHash('sha256').update(JSON.stringify([env.CONTINUUM_STORAGE_PROVIDER||'supabase',env.CONTINUUM_API_URL||'',env.CONTINUUM_SUPABASE_URL||'',token,env.CONTINUUM_DRIVE_ACCOUNT||''])).digest('hex');}
export const erasurePlan={
 local:['Selected project records, conversations, memories, files and preferences','Selected project updates, sessions and local credentials'],
 drive:['Selected project event files in this Google account appDataFolder','Selected project local cache records, offline transfers, credentials and progress'],
 supabase:['Selected owned workspace and its projects, conversations, messages and memories','Workspace credentials, sync updates, jobs, relay links and other cascading workspace records'],
};
export function eraseLocalProject(storage:LocalStorage,project:string,confirmation:string){
 if(!uuid.test(project)||confirmation!==project)throw Error('Confirm erasure by typing the exact project UUID');
 storage.exportProject(project);storage.deleteProject(project);
 return {erased:true,scope:project,deleted:erasurePlan.local,remaining:'Other projects, other devices and backups remain. Logical deletion is not forensic erasure.'};
}
type EraseTransport={list(page?:string):Promise<{files:DriveFile[];nextPageToken?:string}>;download(id:string):Promise<any>;delete(id:string):Promise<unknown>};
export async function eraseDriveProject(cache:DriveCache,transport:EraseTransport,project:string,confirmation:string){
 if(!uuid.test(project)||confirmation!==project)throw Error('Confirm erasure by typing the exact project UUID');
 cache.local.exportProject(project);
 let page:string|undefined;const seen=new Set<string>();const ids:string[]=[];
 do {const result=await transport.list(page);for(const file of result.files){const event=await transport.download(file.id);if(event?.account_id!==cache.account)throw Error('Drive account mismatch; erasure stopped');if(event.project_id===project)ids.push(file.id);}page=result.nextPageToken;if(page){if(seen.has(page))throw Error('Repeated Drive cursor');seen.add(page);}}while(page);
 // Delete the matching remote files first. Failure retains the local cache for recovery/retry.
 for(const id of ids)await transport.delete(id);
 cache.local.transaction(()=>{
  cache.local.database.prepare('DELETE FROM drive_record_variants WHERE record_id IN (SELECT id FROM records WHERE project_id=?)').run(project);
  cache.local.database.prepare('DELETE FROM drive_events WHERE project_id=?').run(project);
  cache.local.deleteProject(project);
 });
 return {erased:true,scope:project,deleted:erasurePlan.drive,remaining:'Other projects, other devices and backups remain. Disconnect other devices first: another cached replica could recreate content. No global remote erasure guarantee.'};
}
/** Only exact private filenames under the selected home; no recursive deletion. */
export async function forgetDestination(home:string,token:string,env:NodeJS.ProcessEnv){
 const base=join(home,'.continuum'),fingerprint=destinationFingerprint(env,token);
 const list=async(path:string)=>readdir(path).catch(()=>[] as string[]);
 let cleared=0;
 for(const entry of await list(join(base,'sync'))){
  if(!/^[a-f0-9]{64}$/.test(entry))continue;
  const file=join(base,'sync',entry,'state.json');
  const state=await readFile(file,'utf8').then(JSON.parse).catch(()=>null);
  if(state?.destination!==fingerprint)continue;
  state.pending=[];state.queue_notice='Destination disconnected. Pending transfers cleared; stored content remains.';
  await writeFile(file,JSON.stringify(state),{mode:0o600});cleared++;
 }
 for(const name of await list(join(base,'projects'))){
  if(!uuid.test(name.replace(/\.json$/,''))||!name.endsWith('.json'))continue;
  const file=join(base,'projects',name),binding=await readFile(file,'utf8').then(JSON.parse).catch(()=>null);
  if(binding?.token!==token)continue;
  const {token:_token,...metadata}=binding;
  await writeFile(file,JSON.stringify({...metadata,token:'',disconnected:true}),{mode:0o600});
 }
 const saved=await readFile(join(base,'token'),'utf8').catch(()=>'');
 if(saved.trim()===token){await unlink(join(base,'token')).catch(()=>{});await unlink(join(base,'device.json')).catch(()=>{});}
 return {queues_cleared:cleared,remaining:'Stored conversations, memories, files, projects and SQLite remain. Other destination queues, other devices and backups remain. Remove any environment-supplied credential separately.'};
}
export async function forgetDriveProfile(home:string,profile:string,account:string){
 const dir=join(home,'.continuum','projects');
 for(const name of await readdir(dir).catch(()=>[] as string[])){
  if(!name.endsWith('.json')||!uuid.test(name.slice(0,-5)))continue;
  const binding=await readFile(join(dir,name),'utf8').then(JSON.parse).catch(()=>null);
  if(binding?.provider==='drive'&&binding.drive_profile===profile&&binding.drive_account===account&&binding.token)
    await forgetDestination(home,binding.token,{CONTINUUM_STORAGE_PROVIDER:'drive',CONTINUUM_DRIVE_ACCOUNT:account});
 }
}
