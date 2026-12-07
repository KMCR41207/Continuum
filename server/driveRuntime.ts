import {createHash} from 'node:crypto';
import {dirname,join} from 'node:path';
import {DriveCache} from './driveCache.ts';
import {DriveOAuth} from './driveOAuth.ts';
import {DriveTransport} from './driveTransport.ts';
import {osDriveCredentials} from './driveCredentials.ts';
import {localStoragePath} from './localStorage.ts';

export function driveCachePath(home:string,account:string){
 if(!account||account.length>200)throw Error('Invalid Drive account');
 return join(dirname(localStoragePath(home)),'drive',createHash('sha256').update(account).digest('hex')+'.sqlite');
}
export function driveAuthorization(profile:string){
 if(!/^[a-zA-Z0-9_-]{1,100}$/.test(profile))throw Error('Invalid Drive profile');
 return new DriveOAuth(osDriveCredentials(),profile);
}
/** Private owner action used by approved CLI/browser review, not ordinary agent RPC. */
export async function reviewDriveMemory(home:string,profile:string,account:string,token:string,project:string,id:string,status:'approved'|'rejected'){
 const authorization=driveAuthorization(profile);
 if((await authorization.credentials()).account_id!==account)throw Error('Drive account mismatch');
 const cache=new DriveCache(driveCachePath(home,account),account);
 try{
  const result=cache.reviewMemory(token,project,id,status);
  let connection='connected';try{await cache.sync(new DriveTransport(authorization,account));}catch{connection='unavailable';}
  return {...result,sync_status:{...cache.status(),connection}};
 }finally{cache.close();}
}
/** One bounded sync attempt per request; offline writes remain durable in the account cache. */
export async function callDrive(home:string,profile:string,account:string,token:string,operation:string,args:Record<string,unknown>={}){
 const authorization=driveAuthorization(profile);
 // Verify the OS-stored account before touching its cache; never use a default account.
 if((await authorization.credentials()).account_id!==account)throw Error('Drive account mismatch; reconnect the bound profile');
 const cache=new DriveCache(driveCachePath(home,account),account);
 try{
  // Authorization must precede network side effects, including uploading this account's outbox.
  cache.local.invoke(token,'status');
  const scope=cache.local.database.prepare('SELECT project_id FROM credentials WHERE hash=?').get(createHash('sha256').update(token).digest('hex'));
  if(args.project_id&&scope?.project_id!==args.project_id)throw Error('Project access denied');
  if(operation==='disconnect'){
    cache.clearQueue(String(scope!.project_id));cache.local.revoke(token);
    return {revoked:true,remaining:'Local cache, saved Drive events and memories remain. Use drive disconnect to revoke this Google OAuth profile.'};
  }
  const transport=new DriveTransport(authorization,account);
  let syncError=false;
  const writing=['start_session','publish_progress','end_session','capture_conversation','save_memory','save_project_note','update_memory','save_project_file','delete_record','save_preferences'].includes(operation);
  // Commit writes before network work so a terminated lifecycle hook cannot lose its checkpoint.
  let result:any;
  if(writing)result=cache.execute(token,operation,args);
  try{await cache.sync(transport);}catch{syncError=true;}
  if(!writing)result=cache.execute(token,operation,args);
  if(Array.isArray(result))return result;
  return {...result,...(result?.capabilities?{capabilities:{...result.capabilities,cross_device:true}}:{}),sync_status:{...cache.status(),connection:syncError?'unavailable':'connected'},...(result?.pending_remote?{cloud_persisted:cache.status().pending===0 && cache.status().discarded===0,pending_remote:cache.status().pending>0}:{})};
 }finally{cache.close();}
}
