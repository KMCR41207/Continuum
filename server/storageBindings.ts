import { readFileSync,writeFileSync,mkdirSync,existsSync,renameSync,unlinkSync } from 'node:fs';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
export type StorageBinding={provider:'local'|'supabase'|'drive';token:string;supabase_url?:string;supabase_key?:string;api_url?:string;drive_profile?:string;drive_account?:string;ide_nonce?:string};
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
function path(home:string,id:string){if(!uuid.test(id))throw Error('Invalid project UUID');return join(home,'.continuum','projects',id.toLowerCase()+'.json');}
export function readBinding(home:string,id:string,erasureMetadataOnly=false):StorageBinding|null{
 const file=path(home,id);if(!existsSync(file))return null;
 const binding=JSON.parse(readFileSync(file,'utf8'));
 if(binding?.disconnected){
  // Only an explicit CLI erasure path can inspect a disconnected marker.
  // Gateways keep the fail-closed default; this never re-enables a credential.
  if(erasureMetadataOnly&&binding.token===''){
   if(binding.provider==='local')return binding;
   if(binding.provider==='drive'&&/^[a-zA-Z0-9_-]{1,100}$/.test(binding.drive_profile??'')&&typeof binding.drive_account==='string'&&binding.drive_account&&binding.drive_account.length<=200)return binding;
  }
  throw Error('Project is disconnected; reconnect explicitly. Stored content remains. No fallback performed.');
 }
 if(!binding||!['local','supabase','drive'].includes(binding.provider)||!/^ctm_[a-f0-9]{64}$/.test(binding.token))throw Error('Invalid canonical storage binding; no fallback');
 if(binding.ide_nonce!==undefined&&(typeof binding.ide_nonce!=='string'||!uuid.test(binding.ide_nonce)))throw Error('Invalid IDE storage binding');
 if(binding.provider==='drive'&&(!/^[a-zA-Z0-9_-]{1,100}$/.test(binding.drive_profile??'')||typeof binding.drive_account!=='string'||!binding.drive_account||binding.drive_account.length>200))throw Error('Invalid canonical Drive account; no fallback');
 return binding;
}
export function bindStorage(home:string,id:string,binding:StorageBinding){
 const previous=readBinding(home,id);
 if(previous && JSON.stringify(previous)!==JSON.stringify(binding))throw Error('Project already has canonical storage. Explicit verified migration is required.');
 const file=path(home,id);mkdirSync(join(home,'.continuum','projects'),{recursive:true,mode:0o700});
 // Exclusive creation prevents two competing initial bindings from overwriting each other.
 if(!previous)writeFileSync(file,JSON.stringify(binding),{mode:0o600,flag:'wx'});
}

export function removeStorageBinding(home: string, project: string, binding: StorageBinding) {
 if (JSON.stringify(readBinding(home, project)) !== JSON.stringify(binding)) throw Error('Project storage changed. Retry disconnecting the IDE.');
 unlinkSync(path(home, project));
}
export function bindingEnvironment(home:string,binding:StorageBinding):NodeJS.ProcessEnv{
 if(binding.provider==='drive')return {CONTINUUM_STORAGE_PROVIDER:'drive',CONTINUUM_LOCAL_HOME:home,CONTINUUM_TOKEN:binding.token,CONTINUUM_DRIVE_PROFILE:binding.drive_profile,CONTINUUM_DRIVE_ACCOUNT:binding.drive_account};
 return binding.provider==='local'?{CONTINUUM_STORAGE_PROVIDER:'local',CONTINUUM_LOCAL_HOME:home,CONTINUUM_TOKEN:binding.token}:{CONTINUUM_TOKEN:binding.token,CONTINUUM_SUPABASE_URL:binding.supabase_url,CONTINUUM_SUPABASE_KEY:binding.supabase_key,CONTINUUM_API_URL:binding.api_url};
}

export function replaceSupabaseCredential(home: string, id: string, previous: StorageBinding, next: StorageBinding) {
 const file = path(home, id);
 if (previous.provider !== "supabase" || next.provider !== "supabase" ||
     next.api_url !== previous.api_url || next.supabase_url !== previous.supabase_url ||
     !/^ctm_[a-f0-9]{64}$/.test(next.token)) throw Error("Credential renewal requires the same Supabase storage destination");
 if (JSON.stringify(readBinding(home, id)) !== JSON.stringify(previous))
   throw Error("Project storage changed. Review the binding and try again.");
 const temporary = file + "." + randomUUID() + ".tmp";
 writeFileSync(temporary, JSON.stringify(next), {mode: 0o600, flag: "wx"});
 try { renameSync(temporary, file); }
 catch (error) { unlinkSync(temporary); throw error; }
}
