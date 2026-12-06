import {test} from 'node:test';import assert from 'node:assert/strict';
let listener;let state={};let revoked=false;
globalThis.chrome={storage:{local:{get:async()=>structuredClone(state),set:async v=>{state={...state,...v};},setAccessLevel:async()=>{}}},runtime:{id:'fixture',getURL:p=>'chrome-extension://fixture/'+p,onMessage:{addListener:f=>{listener=f;}},onInstalled:{addListener:()=>{}}},alarms:{create:()=>{},onAlarm:{addListener:()=>{}}}};
globalThis.fetch=async(_url,options)=>{revoked=String(_url).endsWith('/disconnect');return new Response(JSON.stringify({revoked:true}));};
const {contentHash}=await import('../../apps/browser-extension/src/lib/normalizer.js');await import('../../apps/browser-extension/src/background.js');
const send=message=>new Promise(resolve=>listener(message,{id:'fixture',url:'chrome-extension://fixture/options.html'},resolve));
test('F06: disconnect revokes current destination, clears its queue/credentials, preserves other queues and stored content',async()=>{
 const endpoint='http://127.0.0.1:1',token='fixture-token';const credential=await contentHash({token});
 state={endpoint,token,consent:true,consentRevision:1,queue:[{hash:'mine',endpoint,credential},{hash:'other',endpoint:'http://127.0.0.1:2',credential}],history:[],sent:['stored-conversation']};
 const result=await send({type:'disconnect'});assert.equal(result.revoked,true);assert.equal(revoked,true);assert.equal(state.token,'');assert.deepEqual(state.queue.map(q=>q.hash),['other']);assert.deepEqual(state.sent,['stored-conversation']);assert.match(result.remaining,/conversations|memories/i);
 assert.ok((await send({type:'erase_extension_data',confirmation:'wrong'})).error);
 assert.deepEqual(state.sent,['stored-conversation']);
 assert.equal((await send({type:'erase_extension_data',confirmation:'ERASE EXTENSION DATA'})).erased,true);
 assert.deepEqual(state.queue,[]);assert.deepEqual(state.history,[]);assert.deepEqual(state.sent,[]);
});
