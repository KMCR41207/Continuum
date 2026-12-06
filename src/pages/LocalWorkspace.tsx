import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Brand, Notice } from '../components/ui';
type Pair={token:string;project_id:string};
const endpoint='http://127.0.0.1:3102';
export function LocalWorkspace(){
 const [pair,setPair]=useState<Pair|null>(()=>{try{return JSON.parse(sessionStorage.getItem('continuum-local-pair')||'null');}catch{return null;}});
 const [error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false),[records,setRecords]=useState<any[]>([]),[detail,setDetail]=useState<any>(null);
 async function perform(fn:()=>Promise<void>){setBusy(true);setError('');setNotice('');try{await fn();}catch(e){setError(e instanceof Error?e.message:'Local runtime unavailable');}finally{setBusy(false);}}
 async function request(operation:string,args:Record<string,unknown>={}){
  if(!pair)throw Error('Pair this browser first');
  const response=await fetch(`${endpoint}/api/v1/agent/${operation}`,{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${pair.token}`},body:JSON.stringify({project_id:pair.project_id,...args}),signal:AbortSignal.timeout(10000)});
  const body=await response.json();if(!response.ok)throw Error(body.error||'Local request failed');return body;
 }
 async function connect(e:FormEvent<HTMLFormElement>){e.preventDefault();const data=new FormData(e.currentTarget);await perform(async()=>{
  const response=await fetch(`${endpoint}/api/v1/pair`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code:data.get('code')}),signal:AbortSignal.timeout(10000)});
  const body=await response.json();if(!response.ok)throw Error(body.error||'Pairing failed');
  if(!/^ctm_[a-f0-9]{64}$/.test(body.token)||typeof body.project_id!=='string')throw Error('Invalid pairing response');
  sessionStorage.setItem('continuum-local-pair',JSON.stringify(body));setPair(body);setNotice('Browser paired with your local project.');
 });}
 async function load(operation:string){await perform(async()=>{const result=await request(operation);setDetail(null);setRecords(Array.isArray(result)?result:[]);setNotice('Loaded from this device.');});}
 async function save(e:FormEvent<HTMLFormElement>){e.preventDefault();const form=e.currentTarget,data=new FormData(form);await perform(async()=>{
  const result=await request('save_memory',{content:String(data.get('content'))});setNotice(`Memory ${result.id} saved for owner review.`);form.reset();
 });}
 async function capture(e:FormEvent<HTMLFormElement>){e.preventDefault();const form=e.currentTarget,data=new FormData(form);await perform(async()=>{
  const result=await request('capture_conversation',{conversation:JSON.parse(String(data.get('conversation')))});setNotice(`Conversation ${result.id} saved on this device.`);form.reset();
 });}
 return <main className="content inner-page personal-storage-setup"><Brand/><h1>Your local workspace</h1>
  <p>Data stays in the Continuum runtime on this computer. No hosted account is needed for this page. Keep the runtime running.</p>
  {error&&<Notice error>{error} Start the runtime again or pair a new browser session. Browser local-network permission may be required.</Notice>}{notice&&<Notice>{notice}</Notice>}
  {!pair?<section className="app-section"><h2>Pair this browser</h2><p>Approve this exact website origin from your source runtime:</p><pre><code>{`continuum storage bridge --project YOUR_PROJECT_UUID --origin ${window.location.origin} --capture --write --approve`}</code></pre>
   <p>Enter the private one-use runtime code. Pairing is saved for this browser tab session. Never enter Google credentials here.</p>
   <form onSubmit={connect}><label>Pairing code<input name="code" autoComplete="off" required maxLength={64}/></label><button className="button" disabled={busy}>Pair local runtime</button></form></section>:
   <><section className="app-section"><h2>Connected project</h2><p>{pair.project_id}</p><div className="button-row">
    <button className="button secondary" disabled={busy} onClick={()=>void perform(async()=>{const result=await request('status');setNotice(result.connected?'Local runtime is connected.':'Local runtime unavailable');})}>Test connection</button>
    <button className="button secondary" disabled={busy} onClick={()=>void load('search_conversations')}>Conversations</button>
    <button className="button secondary" disabled={busy} onClick={()=>void load('search_memory')}>Approved memories</button>
    <button className="button secondary" disabled={busy} onClick={()=>void load('list_project_files')}>Files</button>
    <button className="button secondary" disabled={busy} onClick={()=>void perform(async()=>{
      let revoked=false;
      try{await request('disconnect');revoked=true;}finally{sessionStorage.removeItem('continuum-local-pair');setPair(null);setRecords([]);setDetail(null);
        setNotice(revoked?'Browser credential revoked. Stored local conversations, memories, files and SQLite remain.':'Browser credential removed from this tab; runtime revocation was not confirmed. Revoke it through the CLI. Stored SQLite content remains.');}
    })}>Disconnect this tab</button>
   </div><p>Revocation: <code>continuum storage clients --project UUID</code>, then <code>continuum storage revoke --project UUID --id CLIENT_ID --approve</code>.</p></section>
   <section className="app-section"><h2>Saved records</h2>{records.map(record=><article key={record.id}><button className="button secondary" disabled={busy} onClick={()=>void perform(async()=>{setDetail(record.messages===undefined&&record.platform?await request('get_conversation',{id:record.id}):record);})}>{record.title||record.content||record.name}</button></article>)}
    {detail&&<pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{JSON.stringify(detail,null,2)}</pre>}
   </section>
   <section className="app-section"><h2>Propose a memory</h2><form onSubmit={save}><label>Memory<textarea name="content" required maxLength={4000}/></label><button className="button" disabled={busy}>Save for review</button></form><p>Approve from the owner CLI using <code>storage approve-memory --project UUID --id ID --approve</code>.</p></section>
   <section className="app-section"><h2>Import a conversation</h2><p>Use normalized JSON with title, platform and messages. Add metadata.source_url to preserve identity across captures.</p><form onSubmit={capture}><label>Conversation JSON<textarea name="conversation" required maxLength={12000000}/></label><button className="button" disabled={busy}>Save locally</button></form></section></>}
  <p>Local storage is device-specific. Export backups through the CLI. <Link to="/storage">Storage options</Link> · <Link to="/help">Help</Link></p>
 </main>;
}
