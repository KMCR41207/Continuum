import {it,expect} from 'vitest';
import {Client} from '@modelcontextprotocol/client';
import {StdioClientTransport} from '@modelcontextprotocol/client/stdio';
import {mkdtempSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {join,resolve} from 'node:path';import {randomUUID} from 'node:crypto';
import {LocalStorage,localStoragePath} from '../../server/localStorage';
import { createServer } from 'node:http';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { z } from 'zod';
it('independent stdio MCP processes exchange durable scoped progress and a fresh process retrieves the latest context',async()=>{
 const home=mkdtempSync(join(tmpdir(),'continuum-mcp-process-')),storage=new LocalStorage(localStoragePath(home)),clients:Client[]=[];
 const firstToken='ctm_'+'a'.repeat(64),secondToken='ctm_'+'b'.repeat(64),project=storage.createProject('MCP QA',firstToken);
 storage.grant(project,secondToken);const other=storage.createProject('Other tenant','ctm_'+'c'.repeat(64));
 try{
  const connect=async(token:string)=>{
   const client=new Client({name:'disposable-process-qa',version:'1'});
   const transport=new StdioClientTransport({command:process.execPath,args:[resolve('server/mcp.ts')],env:{CONTINUUM_STORAGE_PROVIDER:'local',CONTINUUM_LOCAL_HOME:home,CONTINUUM_TOKEN:token},stderr:'pipe'});
   // No credentials or content from a real account enter this test process.
   clients.push(client);await client.connect(transport);
   return {client,call:async(name:string,args:Record<string,unknown>={})=>{
    const result=await client.callTool({name,arguments:{project_id:project,...args}});
    expect(result.isError).not.toBe(true);return JSON.parse((result.content as any)[0].text).data;
   }};
  };
  const a=await connect(firstToken),b=await connect(secondToken),session=randomUUID(),secondSession=randomUUID();
  await a.call('start_session',{session_id:session});
  expect(await a.call('publish_progress',{session_id:session,base_revision:0,idempotency_key:randomUUID(),progress:{summary:'Agent A decision'}})).toMatchObject({persisted:true,revision:1});
  expect(await b.call('get_project_state')).toMatchObject({revision:1});
  await b.call('start_session',{session_id:secondSession});
  expect(await b.call('publish_progress',{session_id:secondSession,base_revision:1,idempotency_key:randomUUID(),progress:{summary:'Agent B continuation'}})).toMatchObject({persisted:true,revision:2});
  await a.client.close();const fresh=await connect(firstToken);
  const updates=await fresh.call('get_project_updates',{after_revision:1});expect(updates.updates).toHaveLength(1);expect(updates.updates[0].revision).toBe(2);
  const denied=await fresh.client.callTool({name:'get_project_state',arguments:{project_id:other}});expect(denied.isError).toBe(true);
  await b.call('end_session',{session_id:secondSession,base_revision:2,idempotency_key:randomUUID(),progress:{summary:'Completed disposable QA'},status:'completed'});
  expect(await fresh.call('get_project_state')).toMatchObject({revision:3});
  storage.revoke(secondToken);const revoked=await b.client.callTool({name:'get_project_state',arguments:{project_id:project}});expect(revoked.isError).toBe(true);
 }finally{await Promise.all(clients.map(client=>client.close()));storage.close();rmSync(home,{recursive:true,force:true});}
},30000);

it('keeps the Kiro MCP session connected when its storage endpoint becomes available later', async () => {
 const project = randomUUID();
 let online = false;
 const api = createServer((request, response) => {
  request.resume();
  response.writeHead(online ? 200 : 503, { 'Content-Type': 'application/json' });
  response.end(JSON.stringify(online ? { project_id: project, revision: 1, updates: [] } : { error: 'Offline fixture' }));
 });
 const client = new Client({ name: 'kiro-recovery-qa', version: '1' });
 api.listen(0, '127.0.0.1');
 await once(api, 'listening');
 try {
  const transport = new StdioClientTransport({
   command: process.execPath,
   args: [resolve('server/kiro-mcp.ts')],
   env: { CONTINUUM_API_URL: `http://127.0.0.1:${(api.address() as AddressInfo).port}`, CONTINUUM_TOKEN: 'ctm_' + 'a'.repeat(64) },
   stderr: 'pipe',
  });
  await client.connect(transport);
  const read = () => client.callTool({ name: 'get_project_state', arguments: { project_id: project } });
  expect((await read()).isError).toBe(true);
  online = true;
  const result = await read();
  expect(result.isError).not.toBe(true);
  const message = z.object({ type: z.literal('text'), text: z.string() }).parse(Array.isArray(result.content) ? result.content[0] : undefined);
  expect(JSON.parse(message.text)).toMatchObject({ data: { project_id: project, revision: 1 } });
 } finally {
  await client.close();
  await new Promise<void>((resolve) => api.close(() => resolve()));
 }
}, 15000);
