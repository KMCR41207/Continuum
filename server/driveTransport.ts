import {randomBytes} from 'node:crypto';
export type DriveFile={id:string;appProperties?:Record<string,string>;trashed?:boolean};
type DriveAuthorization={accessToken():Promise<string>;credentials():Promise<{account_id:string}>};
const validId=(id:string)=>{if(!/^[a-zA-Z0-9_-]{1,200}$/.test(id))throw Error('Invalid Drive file ID');return id;};
/** Fixed Google endpoints only; immutable event payloads, never SQLite files. */
export class DriveTransport{
 private auth:DriveAuthorization;
 private account:string;
 private fetcher:typeof fetch;
 private wait:(ms:number)=>Promise<void>;
 constructor(auth:DriveAuthorization,account:string,fetcher:typeof fetch=fetch,wait:(ms:number)=>Promise<void>=ms=>new Promise(r=>setTimeout(r,ms))){this.auth=auth;this.account=account;this.fetcher=fetcher;this.wait=wait;}
 private async request(path:string,options:RequestInit={},upload=false){
  if(!path.startsWith('/')||path.includes('..'))throw Error('Invalid Drive API route');
  if((await this.auth.credentials()).account_id!==this.account)throw Error('Drive account mismatch; project access denied');
  const accessToken=await this.auth.accessToken();
  let response:Response|undefined;
  for(let attempt=0;attempt<5;attempt++){
   try{
    response=await this.fetcher(`https://www.googleapis.com${upload?'/upload':''}/drive/v3${path}`,{...options,headers:{...options.headers,Authorization:`Bearer ${accessToken}`},redirect:'error',signal:AbortSignal.timeout(20000)});
    if(response.ok||response.status===409)return response;
    if(response.status===410&&path.startsWith('/changes?'))throw new DriveCursorExpiredError('Drive cursor expired; a complete event rescan is required');
    const detail=await response.clone().json().catch(()=>null);
    const retry=response.status===429||response.status>=500||(response.status===403&&detail?.error?.errors?.some((x:any)=>['rateLimitExceeded','userRateLimitExceeded'].includes(x.reason)));
    if(!retry)throw new PermanentDriveError('Drive access denied or unavailable; reconnect if authorization expired');
   }catch(error){if(error instanceof PermanentDriveError)throw error;}
   if(attempt<4)await this.wait(Math.min(8000,500*2**attempt)+Math.floor(Math.random()*250));
  }
  throw Error('Drive unavailable after bounded retries; pending events retained');
 }
 async allocateId(){const response=await this.request('/files/generateIds?count=1&space=appDataFolder&type=files');const result=await response.json();return validId(result.ids?.[0]??'');}
 async upload(fileId:string,event:Record<string,unknown>){
  validId(fileId);const content=JSON.stringify(event);
  if(Buffer.byteLength(content)>15000000)throw Error('Drive event exceeds limit');
  const boundary='continuum_'+randomBytes(18).toString('hex');
  const metadata={id:fileId,name:'continuum-event.json',mimeType:'application/json',parents:['appDataFolder'],appProperties:{continuum:'event-v1',event_id:String(event.event_id),account_id:this.account}};
  const body=`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n--${boundary}\r\nContent-Type: application/json\r\n\r\n${content}\r\n--${boundary}--\r\n`;
  await this.request('/files?uploadType=multipart&fields=id',{method:'POST',headers:{'Content-Type':`multipart/related; boundary=${boundary}`},body},true);
  const saved=await this.download(fileId);
  if(JSON.stringify(saved)!==content)throw Error('Drive persistence readback mismatch; acknowledgement withheld');
  return {file_id:fileId,persisted:true};
 }
 async download(fileId:string){
  const response=await this.request(`/files/${validId(fileId)}?alt=media`),reader=response.body?.getReader();if(!reader)throw Error('Missing Drive event body');
  const chunks:Uint8Array[]=[];let size=0;
  try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>15000000){await reader.cancel();throw Error('Drive event exceeds limit');}chunks.push(value);}}
  finally{reader.releaseLock();}
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
 }
 async delete(fileId:string){await this.request(`/files/${validId(fileId)}`,{method:'DELETE'});return {deleted:true};}
 async list(pageToken?:string):Promise<{files:DriveFile[];nextPageToken?:string}>{
  const query=new URLSearchParams({spaces:'appDataFolder',pageSize:'100',q:"trashed = false and appProperties has { key='continuum' and value='event-v1' }",fields:'nextPageToken,files(id,appProperties,trashed)'});if(pageToken)query.set('pageToken',pageToken);
  return (await this.request('/files?'+query)).json();
 }
 async startCursor():Promise<string>{const result=await (await this.request('/changes/startPageToken')).json();if(typeof result.startPageToken!=='string')throw Error('Missing Drive cursor');return result.startPageToken;}
 async changes(cursor:string):Promise<{changes:{fileId:string;removed?:boolean;file?:DriveFile}[];nextPageToken?:string;newStartPageToken?:string}>{
  const query=new URLSearchParams({pageToken:cursor,spaces:'appDataFolder',pageSize:'100',fields:'nextPageToken,newStartPageToken,changes(fileId,removed,file(id,appProperties,trashed))'});return (await this.request('/changes?'+query)).json();
 }
}
class PermanentDriveError extends Error{}
export class DriveCursorExpiredError extends PermanentDriveError{}
