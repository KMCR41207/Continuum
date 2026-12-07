import {test} from 'node:test';import assert from 'node:assert/strict';import {pairRuntime,runtimeEndpoint} from '../../apps/browser-extension/src/lib/runtime.js';
test('runtime pairing permits only loopback, binds the selected provider and never silently enables capture',async()=>{
 for(const url of ['https://external.example','http://127.0.0.1:3102/path','http://user@localhost:3102','http://localhost:3102?x=1','http://localhost:3102'])assert.throws(()=>runtimeEndpoint(url));
 let posted;const fetcher=async(url,options)=>{posted={url,body:JSON.parse(options.body)};return Response.json({provider:'drive',token:'ctm_'+'a'.repeat(64),project_id:'11111111-1111-4111-8111-111111111111'});};
 const result=await pairRuntime('http://127.0.0.1:3102','x'.repeat(32),'drive',fetcher);assert.equal(posted.url,'http://127.0.0.1:3102/api/v1/pair');assert.equal(result.consent,false);assert.equal(result.runtimeProvider,'drive');assert.equal(result.project,'11111111-1111-4111-8111-111111111111');
 await assert.rejects(pairRuntime('http://127.0.0.1:3102','x'.repeat(32),'local',fetcher),/match/);
});
