import { createServer, type IncomingMessage } from 'node:http';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { LocalStorage } from './localStorage.ts';
import { localRecordOperations } from './localRecords.ts';
import type {AgentCall} from './gateway.ts';
import {runtimeView} from './runtimeViews.ts';

const hash = (s:string) => createHash('sha256').update(s).digest();
export function validateBridgeOrigin(input:string) {
 const origin=new URL(input);
 if(origin.origin === 'null' && !['chrome-extension:','moz-extension:'].includes(origin.protocol)) throw Error('Invalid client origin');
 if(origin.username||origin.password||origin.search||origin.hash||!['','/'].includes(origin.pathname))throw Error('Use an exact client origin');
 if(!['https:','chrome-extension:','moz-extension:'].includes(origin.protocol) && !(origin.protocol==='http:'&&['127.0.0.1','localhost','[::1]'].includes(origin.hostname)))throw Error('Use HTTPS, loopback HTTP or an extension origin');
 return origin.origin === 'null' ? `${origin.protocol}//${origin.host}` : origin.origin;
}
/** One approved project and client origin per running bridge. No generic file/RPC routes. */
export async function startLocalBridge(options:{path:string;project:string;ownerToken:string;origin:string;port?:number;permissions?:{retrieval:boolean;writing:boolean;capture:boolean;review?:boolean;backup?:boolean;erase?:boolean;clearQueue?:boolean};provider?:'local'|'drive';call?:(token:string)=>AgentCall;review?:(id:string,status:'approved'|'rejected')=>Promise<unknown>;nativeBackup?:()=>unknown;erase?:(confirmation:string)=>Promise<unknown>;clearQueue?:()=>unknown}) {
 const origin=validateBridgeOrigin(options.origin), storage=new LocalStorage(options.path);
 try { await storage.call(options.ownerToken)('get_project_state',{project_id:options.project}); }
 catch(error){storage.close();throw error;}
 storage.database.exec(`CREATE TABLE IF NOT EXISTS bridge_clients(hash TEXT PRIMARY KEY REFERENCES credentials(hash) ON DELETE CASCADE,origin TEXT NOT NULL)`);
 if(!storage.database.prepare('PRAGMA table_info(bridge_clients)').all().some(column=>column.name==='review'))storage.database.exec('ALTER TABLE bridge_clients ADD COLUMN review INTEGER NOT NULL DEFAULT 0');
 if(!storage.database.prepare('PRAGMA table_info(bridge_clients)').all().some(column=>column.name==='backup'))storage.database.exec('ALTER TABLE bridge_clients ADD COLUMN backup INTEGER NOT NULL DEFAULT 0');
 if(!storage.database.prepare('PRAGMA table_info(bridge_clients)').all().some(column=>column.name==='erase'))storage.database.exec('ALTER TABLE bridge_clients ADD COLUMN erase INTEGER NOT NULL DEFAULT 0');
 if(!storage.database.prepare('PRAGMA table_info(bridge_clients)').all().some(column=>column.name==='clear_queue'))storage.database.exec('ALTER TABLE bridge_clients ADD COLUMN clear_queue INTEGER NOT NULL DEFAULT 0');
 let pairCode:string|null=randomBytes(24).toString('base64url');
 const expires=Date.now()+300000;
 const operations=new Set([...localRecordOperations,'get_project_state','get_project_updates','start_session','publish_progress','end_session','status','test_connection','list_projects','disconnect','review_memory','review_queue','export_project']);
 const counts=new Map<string,{count:number;until:number}>();
 const server=createServer(async(req,res)=>{
  const address=server.address();
  const port=address&&typeof address==='object'?address.port:0;
  const send=(status:number,body:unknown)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(body));};
  const requestOrigin=req.headers.origin;
  const previouslyApproved=typeof requestOrigin==='string'&&storage.database.prepare('SELECT 1 FROM bridge_clients b JOIN credentials c ON c.hash=b.hash WHERE b.origin=? AND c.revoked=0 LIMIT 1').get(requestOrigin);
  if(req.headers.host!==`127.0.0.1:${port}` || !requestOrigin || (requestOrigin!==origin&&!previouslyApproved)){send(403,{error:'Host or origin denied'});return;}
  res.setHeader('Access-Control-Allow-Origin',requestOrigin);res.setHeader('Vary','Origin');
  if(req.method==='OPTIONS'){
   res.writeHead(204,{'Access-Control-Allow-Methods':'POST','Access-Control-Allow-Headers':'Authorization,Content-Type'});res.end();return;
  }
  if(req.method!=='POST'){send(405,{error:'POST required'});return;}
  const bucket=req.socket.remoteAddress||'local',now=Date.now();
  let counter=counts.get(bucket);if(!counter||counter.until<now){counter={count:0,until:now+60000};counts.set(bucket,counter);}
  if(++counter.count>120){res.setHeader('Retry-After','60');send(429,{error:'Rate limited'});return;}
  if(req.headers['content-type']?.split(';')[0]!=='application/json'){send(415,{error:'JSON required'});return;}
  try{
   if(req.url==='/api/v1/discover'){
    await readBody(req,1024);
    send(200,{available:true,provider:options.provider??'local'});
    return;
   }
   if(req.url==='/api/v1/pair'){
    const body=await readBody(req,1024);
    if(requestOrigin!==origin||!pairCode||Date.now()>expires||typeof body.code!=='string'||!timingSafeEqual(hash(body.code),hash(pairCode))){send(401,{error:'Pairing unavailable or expired'});return;}
    const provider=options.provider??'local';
    if(body.provider!==undefined&&body.provider!==provider){send(409,{error:'This runtime uses a different provider. Select the matching provider and reuse this code.'});return;}
    const token='ctm_'+randomBytes(32).toString('hex');
    storage.grant(options.project,token,options.permissions??{retrieval:true,writing:false,capture:true});
    storage.database.prepare('INSERT INTO bridge_clients(hash,origin,review,backup,erase,clear_queue) VALUES(?,?,?,?,?,?)').run(hash(token).toString('hex'),origin,Number(options.permissions?.review===true),Number(options.permissions?.backup===true),Number(options.permissions?.erase===true),Number(options.permissions?.clearQueue===true&&Boolean(options.clearQueue)));
    pairCode=null;
    send(200,{token,project_id:options.project,provider,permissions:{...options.permissions,review:options.permissions?.review===true,clearQueue:options.permissions?.clearQueue===true&&Boolean(options.clearQueue)}});return;
   }
   const operation=req.url?.match(/^\/api\/v1\/agent\/([a-z_]+)$/)?.[1];
   if(!operation||(!operations.has(operation)&&!['workspace_read','export_native','erase_project','clear_drive_queue'].includes(operation))){send(404,{error:'Operation unavailable'});return;}
   const token=req.headers.authorization?.match(/^Bearer (ctm_[a-f0-9]{64})$/)?.[1];
   if(!token){send(401,{error:'Authentication required'});return;}
   const client=storage.database.prepare('SELECT origin,review,backup,erase,clear_queue FROM bridge_clients WHERE hash=?').get(hash(token).toString('hex'));
   if(!client||client.origin!==requestOrigin){send(403,{error:'Client not paired'});return;}
   const args=await readBody(req,15000000);
   if(args.project_id!=null&&args.project_id!==options.project)throw Error('Project access denied');
   args.project_id=options.project;
   if(operation==='clear_drive_queue'){
    await storage.call(token)('get_project_state',{project_id:options.project});
    if(!client.clear_queue||!options.clearQueue||args.confirmation!==options.project)throw Error('Separate queue approval and exact project confirmation required');
    send(200,await options.clearQueue());return;
   }
   if(operation==='workspace_read'){
    await (options.call?options.call(token):storage.call(token))('get_project_state',{project_id:options.project});
    send(200,runtimeView(storage,options.project,String(args.table),Boolean(client.review)));return;
   }
   if(operation==='erase_project'){
    await storage.call(token)('get_project_state',{project_id:options.project});
    if(!client.erase||!options.erase||args.confirmation!==options.project)throw Error('Separate erasure approval and exact project confirmation required');
    send(200,await options.erase(String(args.confirmation)));return;
   }
   if(operation==='export_project'||operation==='export_native'){
    await storage.call(token)('get_project_state',{project_id:options.project});
    if(!client.backup)throw Error('Backup was not approved for this client');
    if(operation==='export_native'&&!options.nativeBackup)throw Error('Native backup unavailable');
    send(200,operation==='export_native'?await options.nativeBackup!():storage.exportProject(options.project));return;
   }
   // Owner review is an explicitly approved browser capability, never an agent tool.
   if(operation==='review_memory'||operation==='review_queue'){
    await storage.call(token)('get_project_state',{project_id:options.project});
    if(!client.review)throw Error('Memory review was not approved for this client');
    if(operation==='review_queue'){
      const records=storage.database.prepare("SELECT id,body,version FROM records WHERE project_id=? AND kind='memory' AND deleted=0").all(options.project).map(row=>({...JSON.parse(String(row.body)),id:row.id,version:row.version}));
      send(200,records.filter(row=>row.status==='pending'));return;
    }
    if(typeof args.id!=='string'||!['approved','rejected'].includes(String(args.status)))throw Error('Invalid review');
    const result=options.review?await options.review(args.id,args.status as 'approved'|'rejected'):storage.reviewMemory(options.project,args.id,args.status as 'approved'|'rejected');
    send(200,result);return;
   }
   const result=await (options.call?options.call(token):storage.call(token))(operation,args);
   send(200,result);
  }catch{send(400,{error:'Request denied or invalid; no persistence acknowledged'});}
 });
 server.requestTimeout=15000;server.headersTimeout=10000;server.keepAliveTimeout=1000;
 try {await new Promise<void>((resolve,reject)=>{server.once('error',reject);server.listen(options.port??3102,'127.0.0.1',()=>{server.removeListener('error',reject);resolve();});});}
 catch(error){storage.close();throw error;}
 server.once('close',()=>storage.close());
 const address=server.address();
 return {server,pairCode,expires_at:new Date(expires).toISOString(),url:`http://127.0.0.1:${typeof address==='object'&&address?address.port:0}`};
}
async function readBody(req:IncomingMessage,maximum:number):Promise<Record<string,unknown>>{
 const chunks:Buffer[]=[];let size=0;
 for await(const part of req){const chunk=Buffer.from(part);size+=chunk.length;if(size>maximum)throw Error('Body too large');chunks.push(chunk);}
 const value=JSON.parse(Buffer.concat(chunks).toString('utf8'));
 if(!value||typeof value!=='object'||Array.isArray(value))throw Error('Object required');
 return value;
}
