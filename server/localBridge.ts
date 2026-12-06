import { createServer, type IncomingMessage } from 'node:http';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { LocalStorage } from './localStorage.ts';
import { localRecordOperations } from './localRecords.ts';

const hash = (s:string) => createHash('sha256').update(s).digest();
export function validateBridgeOrigin(input:string) {
 const origin=new URL(input);
 if(origin.origin === 'null' && !['chrome-extension:','moz-extension:'].includes(origin.protocol)) throw Error('Invalid client origin');
 if(origin.username||origin.password||origin.search||origin.hash||!['','/'].includes(origin.pathname))throw Error('Use an exact client origin');
 if(!['https:','chrome-extension:','moz-extension:'].includes(origin.protocol) && !(origin.protocol==='http:'&&['127.0.0.1','localhost','[::1]'].includes(origin.hostname)))throw Error('Use HTTPS, loopback HTTP or an extension origin');
 return origin.origin === 'null' ? `${origin.protocol}//${origin.host}` : origin.origin;
}
/** One approved project and client origin per running bridge. No generic file/RPC routes. */
export async function startLocalBridge(options:{path:string;project:string;ownerToken:string;origin:string;port?:number;permissions?:{retrieval:boolean;writing:boolean;capture:boolean}}) {
 const origin=validateBridgeOrigin(options.origin), storage=new LocalStorage(options.path);
 try { await storage.call(options.ownerToken)('get_project_state',{project_id:options.project}); }
 catch(error){storage.close();throw error;}
 storage.database.exec(`CREATE TABLE IF NOT EXISTS bridge_clients(hash TEXT PRIMARY KEY REFERENCES credentials(hash) ON DELETE CASCADE,origin TEXT NOT NULL)`);
 let pairCode:string|null=randomBytes(24).toString('base64url');
 const expires=Date.now()+300000;
 const operations=new Set([...localRecordOperations,'get_project_state','get_project_updates','start_session','publish_progress','end_session','status','test_connection','list_projects','disconnect']);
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
   if(req.url==='/api/v1/pair'){
    const body=await readBody(req,1024);
    if(requestOrigin!==origin||!pairCode||Date.now()>expires||typeof body.code!=='string'||!timingSafeEqual(hash(body.code),hash(pairCode))){send(401,{error:'Pairing unavailable or expired'});return;}
    const token='ctm_'+randomBytes(32).toString('hex');
    storage.grant(options.project,token,options.permissions??{retrieval:true,writing:false,capture:true});
    storage.database.prepare('INSERT INTO bridge_clients VALUES(?,?)').run(hash(token).toString('hex'),origin);
    pairCode=null;
    send(200,{token,project_id:options.project,provider:'local'});return;
   }
   const operation=req.url?.match(/^\/api\/v1\/agent\/([a-z_]+)$/)?.[1];
   if(!operation||!operations.has(operation)){send(404,{error:'Operation unavailable'});return;}
   const token=req.headers.authorization?.match(/^Bearer (ctm_[a-f0-9]{64})$/)?.[1];
   if(!token){send(401,{error:'Authentication required'});return;}
   const client=storage.database.prepare('SELECT origin FROM bridge_clients WHERE hash=?').get(hash(token).toString('hex'));
   if(!client||client.origin!==requestOrigin){send(403,{error:'Client not paired'});return;}
   const args=await readBody(req,15000000);
   send(200,await storage.call(token)(operation,args));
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
