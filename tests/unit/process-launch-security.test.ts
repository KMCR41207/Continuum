import {it, expect} from 'vitest';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {Client} from '@modelcontextprotocol/client';
import {StdioClientTransport} from '@modelcontextprotocol/client/stdio';
import {createServer} from 'node:http';

it('F02: pins a patched cross-spawn in both package-manager overrides and the release lock', () => {
  const pkg=JSON.parse(readFileSync('package.json','utf8'));
  expect(pkg.overrides['cross-spawn']).toBe('7.1.1');
  expect(pkg.pnpm.overrides['cross-spawn']).toBe('7.1.1');
  expect(readFileSync('pnpm-lock.yaml','utf8')).not.toContain('cross-spawn@7.1.0');
  const require=createRequire(import.meta.url);
  const clientRequire=createRequire(require.resolve('@modelcontextprotocol/client/stdio'));
  expect(clientRequire('cross-spawn/package.json').version).toBe('7.1.1');
});

it('F02: launches the real MCP stdio process without shell evaluation on this OS', async () => {
  const client=new Client({name:'security-launch-test',version:'1.0.0'});
  const api=createServer((req,res)=>{req.resume();res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify({permissions:{retrieval:true,writing:true}}));});
  await new Promise<void>(resolve=>api.listen(0,'127.0.0.1',resolve));
  const port=(api.address() as {port:number}).port;
  try {
    await client.connect(new StdioClientTransport({command:process.execPath,args:['server/mcp.ts'],
      env:{PATH:process.env.PATH??'',SystemRoot:process.env.SystemRoot??'',CONTINUUM_API_URL:`http://127.0.0.1:${port}`,CONTINUUM_TOKEN:'fixture-not-a-real-credential'},stderr:'pipe'}));
    const tools=(await client.listTools()).tools.map(t=>t.name);
    expect(tools).toContain('publish_progress');
    expect(tools).toContain('get_project_state');
  } finally {await client.close();await new Promise<void>(resolve=>api.close(()=>resolve()));}
},30000);
