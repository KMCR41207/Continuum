import {createServer} from 'node:http';
import {createHash,randomBytes,timingSafeEqual} from 'node:crypto';
import type {CredentialStore} from './driveCredentials.ts';
export const driveScope='https://www.googleapis.com/auth/drive.appdata';
export type DriveClient={client_id:string;client_secret:string};
type Tokens={access_token:string;refresh_token:string;expires_at:number;account_id:string;client:DriveClient;scope:string};
export function parseDesktopClient(value:unknown):DriveClient{
 const installed=(value as any)?.installed;
 if(!installed||typeof installed.client_id!=='string'||!installed.client_id.endsWith('.apps.googleusercontent.com')||typeof installed.client_secret!=='string'||!installed.client_secret||installed.client_id.length>300||installed.client_secret.length>500)throw Error('Use the private Continuum Desktop installed-app OAuth JSON');
 return {client_id:installed.client_id,client_secret:installed.client_secret};
}
const same=(a:string,b:string)=>timingSafeEqual(createHash('sha256').update(a).digest(),createHash('sha256').update(b).digest());
export class DriveOAuth{
 private pending:Promise<string>|null=null;
 private store:CredentialStore;
 private profile:string;
 private fetcher:typeof fetch;
 constructor(store:CredentialStore,profile:string,fetcher:typeof fetch=fetch){this.store=store;this.profile=profile;this.fetcher=fetcher;}
 async authorize(client:DriveClient,open:(url:string)=>Promise<boolean>,expectedAccount?:string,expectedEmail?:string){
  const requestedEmail = expectedEmail?.trim().toLowerCase();
  if (expectedEmail !== undefined && (!requestedEmail || requestedEmail.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(requestedEmail)))
   throw Error('Provide a valid Google account email');
  const state=randomBytes(32).toString('base64url'),verifier=randomBytes(48).toString('base64url');
  let accept:(code:string)=>void=()=>{},decline:(e:Error)=>void=()=>{};
  const code=new Promise<string>((resolve,reject)=>{accept=resolve;decline=reject;});
  // Attach a rejection handler immediately so timeout during browser startup is safe.
  void code.catch(()=>{});
  const server=createServer((req,res)=>{
   const address=server.address(),port=typeof address==='object'&&address?address.port:0;
   if(req.method!=='GET'||req.headers.host!==`127.0.0.1:${port}`){res.writeHead(403);res.end('Denied');return;}
   const url=new URL(req.url||'/',`http://127.0.0.1:${port}`);
   if(url.pathname!=='/oauth/callback'||!same(url.searchParams.get('state')||'',state)){res.writeHead(403);res.end('Invalid authorization state');return;}
   res.setHeader('Cache-Control','no-store');res.setHeader('Content-Type','text/plain');res.setHeader('Referrer-Policy','no-referrer');
   const authorization=url.searchParams.get('code');
   if(!authorization||authorization.length>4000||url.searchParams.has('error')){res.writeHead(400);res.end('Authorization was not completed.');decline(Error('Google authorization denied'));return;}
   res.end('Authorization received. Return to Continuum.');accept(authorization);
  });
  server.headersTimeout=10000;server.requestTimeout=10000;server.keepAliveTimeout=1000;
  await new Promise<void>((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',()=>{server.removeListener('error',reject);resolve();});});
  const address=server.address(),redirect=`http://127.0.0.1:${typeof address==='object'&&address?address.port:0}/oauth/callback`;
  const timer=setTimeout(()=>decline(Error('Google authorization timed out')),180000);
  try{
   const url=new URL('https://accounts.google.com/o/oauth2/v2/auth');
   url.search=new URLSearchParams({client_id:client.client_id,redirect_uri:redirect,response_type:'code',scope:driveScope,state,code_challenge:createHash('sha256').update(verifier).digest('base64url'),code_challenge_method:'S256',access_type:'offline',prompt:'consent select_account'}).toString();
   if(!await open(url.href))throw Error('Unable to open system browser');
   const result=await this.token({grant_type:'authorization_code',code:await code,redirect_uri:redirect,code_verifier:verifier,client_id:client.client_id,client_secret:client.client_secret});
   if(typeof result.refresh_token!=='string'||!result.refresh_token||typeof result.scope!=='string'||result.scope.split(' ').some((s:string)=>s!==driveScope))throw Error('Offline app-data authorization was not granted');
   const fields = requestedEmail ? 'user(permissionId,emailAddress)' : 'user(permissionId)';
   const about = new URL('https://www.googleapis.com/drive/v3/about');
   about.searchParams.set('fields', fields);
   const response=await this.fetcher(about,{headers:{Authorization:`Bearer ${result.access_token}`},redirect:'error',signal:AbortSignal.timeout(15000)});
   const account=await response.json();if(!response.ok||typeof account.user?.permissionId!=='string')throw Error('Unable to verify the Drive account');
   if(expectedAccount&&account.user.permissionId!==expectedAccount)throw Error('Different Google account selected. Use a separate profile; existing project credentials were preserved.');
   if (requestedEmail && (typeof account.user.emailAddress !== 'string' || account.user.emailAddress.toLowerCase() !== requestedEmail))
    throw Error('Google Drive did not verify the requested Google account. Select that account and try again.');
   const tokens:Tokens={access_token:result.access_token,refresh_token:result.refresh_token,expires_at:Date.now()+result.expires_in*1000,account_id:account.user.permissionId,client,scope:driveScope};
   await this.store.set(this.profile,JSON.stringify(tokens));
   return {connected:true,account_id:tokens.account_id,scope:driveScope};
  }finally{clearTimeout(timer);await new Promise<void>(resolve=>server.close(()=>resolve()));}
 }
 private async token(body:Record<string,string>){
  const response=await this.fetcher('https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams(body),redirect:'error',signal:AbortSignal.timeout(15000)});
  const result=await response.json();
  if(!response.ok||typeof result.access_token!=='string'||!Number.isFinite(result.expires_in)||result.expires_in<=0)throw Error('Google token exchange failed; reconnect if authorization expired or was revoked');
  return result;
 }
 async credentials():Promise<Tokens>{
  const raw=await this.store.get(this.profile);if(!raw)throw Error('Connect Google Drive first');
  const tokens=JSON.parse(raw);
  if(tokens.scope!==driveScope||typeof tokens.account_id!=='string'||typeof tokens.refresh_token!=='string'||typeof tokens.access_token!=='string'||!Number.isFinite(tokens.expires_at)||typeof tokens.client?.client_id!=='string'||typeof tokens.client?.client_secret!=='string')throw Error('Stored Drive credential is invalid; reconnect');
  return tokens;
 }
 async accessToken(){
  if(this.pending)return this.pending;
  this.pending=(async()=>{
   const tokens=await this.credentials();if(tokens.expires_at>Date.now()+60000)return tokens.access_token;
   const result=await this.token({grant_type:'refresh_token',refresh_token:tokens.refresh_token,client_id:tokens.client.client_id,client_secret:tokens.client.client_secret});
   if(result.scope&&result.scope.split(' ').some((s:string)=>s!==driveScope))throw Error('Unexpected Drive grant scope');
   await this.store.set(this.profile,JSON.stringify({...tokens,access_token:result.access_token,
     refresh_token:typeof result.refresh_token==='string'&&result.refresh_token?result.refresh_token:tokens.refresh_token,
     expires_at:Date.now()+result.expires_in*1000}));return result.access_token;
  })();
  try{return await this.pending;}finally{this.pending=null;}
 }
 async disconnect(){
  const tokens=await this.credentials();
  let revoked=false;
  try{const response=await this.fetcher('https://oauth2.googleapis.com/revoke',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({token:tokens.refresh_token}),redirect:'error',signal:AbortSignal.timeout(15000)});revoked=response.ok;}
  catch{}finally{await this.store.delete(this.profile);}
  return {disconnected:true,revoked,...(!revoked?{warning:'Local OAuth credentials removed, but Google revocation was not confirmed. Remove Continuum access in your Google account connected-app settings.'}:{})};
 }
}
