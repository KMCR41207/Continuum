import {it,expect} from 'vitest';
import {DriveOAuth,driveScope,parseDesktopClient} from '../../server/driveOAuth';
import type {CredentialStore} from '../../server/driveCredentials';
const client={client_id:'qa.apps.googleusercontent.com',client_secret:'fixture-not-a-credential'};
function memoryStore(){let value:string|null=null;return {get:async(_account:string)=>value,set:async(_account:string,v:string)=>{value=v;},delete:async(_account:string)=>{value=null;}} satisfies CredentialStore;}
it('uses desktop PKCE random state loopback and only appdata, then refreshes and revokes',async()=>{
 const store=memoryStore();let requests=0;
 const fetcher=async(input:any,options:any)=>{
  const url=String(input);if(url.includes('/about?'))return Response.json({user:{permissionId:'fixture-account'}});
  if(url.endsWith('/revoke'))return new Response('',{status:200});
  requests++;const body=new URLSearchParams(options.body);
  if(body.get('grant_type')==='authorization_code'){expect(body.get('code_verifier')?.length).toBeGreaterThan(40);expect(body.get('code')).toBe('fixture-code');}
  return Response.json({access_token:'fixture-access',refresh_token:requests===1?'fixture-refresh':'fixture-rotated',expires_in:3600,scope:driveScope});
 };
 const oauth=new DriveOAuth(store,'qa',fetcher as typeof fetch);
 expect(await oauth.authorize(client,async href=>{
  const url=new URL(href);expect(url.origin).toBe('https://accounts.google.com');expect(url.searchParams.get('scope')).toBe(driveScope);expect(url.searchParams.get('code_challenge_method')).toBe('S256');expect(url.searchParams.has('client_secret')).toBe(false);
  const callback=new URL(url.searchParams.get('redirect_uri')!);expect(callback.hostname).toBe('127.0.0.1');callback.search=new URLSearchParams({code:'fixture-code',state:'wrong'}).toString();expect((await fetch(callback)).status).toBe(403);
  callback.searchParams.set('state',url.searchParams.get('state')!);expect((await fetch(callback)).status).toBe(200);return true;
 })).toEqual({connected:true,account_id:'fixture-account',scope:driveScope});
 const stored=await oauth.credentials();await store.set('qa',JSON.stringify({...stored,expires_at:0}));
 expect(await oauth.accessToken()).toBe('fixture-access');expect(requests).toBe(2);expect((await oauth.credentials()).refresh_token).toBe('fixture-rotated');
 expect(await oauth.disconnect()).toEqual({disconnected:true,revoked:true});expect(await store.get('qa')).toBe(null);
});
it('rejects web client configuration, denied browser startup and broader scopes',async()=>{
 expect(()=>parseDesktopClient({web:client})).toThrow(/Desktop/);
 expect(parseDesktopClient({installed:client})).toEqual(client);
 const oauth=new DriveOAuth(memoryStore(),'qa');await expect(oauth.authorize(client,async()=>false)).rejects.toThrow(/browser/);
});
it('saves a new Drive profile only for the requested Google email', async () => {
 const store = memoryStore();
 let emailAddress = 'other@example.com';
 const fetcher: typeof fetch = async input => String(input).includes('/about?')
  ? Response.json({ user: { permissionId: 'fixture-account', emailAddress } })
  : Response.json({ access_token: 'fixture-access', refresh_token: 'fixture-refresh', expires_in: 3600, scope: driveScope });
 const oauth = new DriveOAuth(store, 'qa', fetcher);
 const open = async (href: string) => {
  const authorization = new URL(href);
  const callback = new URL(authorization.searchParams.get('redirect_uri')!);
  callback.search = new URLSearchParams({ code: 'fixture-code', state: authorization.searchParams.get('state')! }).toString();
  expect((await fetch(callback)).status).toBe(200);
  return true;
 };
 await expect(oauth.authorize(client, open, undefined, 'requested@example.com')).rejects.toThrow(/requested Google account/i);
 expect(await store.get('qa')).toBeNull();
 emailAddress = 'Requested@example.com';
 await expect(oauth.authorize(client, open, undefined, 'requested@example.com')).resolves.toMatchObject({ connected: true, account_id: 'fixture-account' });
 expect(await oauth.credentials()).not.toHaveProperty('emailAddress');
});
it('F06: disconnect clears OS-stored credentials even when remote revocation is unavailable and reports it honestly',async()=>{
 const store=memoryStore();await store.set('qa',JSON.stringify({access_token:'fixture',refresh_token:'fixture',expires_at:Date.now()+10000,account_id:'qa',client,scope:driveScope}));
 const oauth=new DriveOAuth(store,'qa',async()=>{throw Error('offline');});
 expect(await oauth.disconnect()).toMatchObject({disconnected:true,revoked:false});expect(await store.get('qa')).toBe(null);
});
