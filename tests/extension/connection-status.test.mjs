import {test} from 'node:test';
import assert from 'node:assert/strict';
let listener;let state={};let mode='valid';let release;
globalThis.chrome={storage:{local:{get:async()=>structuredClone(state),set:async v=>{state={...state,...structuredClone(v)};},setAccessLevel:async()=>{}}},runtime:{id:"fixture",getURL:path=>"chrome-extension://fixture/"+path,onMessage:{addListener:fn=>{listener=fn;}},onInstalled:{addListener:()=>{}}},alarms:{create:()=>{},onAlarm:{addListener:()=>{}}}};
globalThis.fetch=async()=>{
 if(mode==='offline')throw Error('offline');
 if(mode==='pending')await new Promise(resolve=>{release=resolve;});
 return new Response(JSON.stringify(mode==='invalid'?{error:'denied',code:'unauthorized'}:{permissions:{capture:true}}),{status:mode==='invalid'?401:200});
};
await import('../../apps/browser-extension/src/background.js');
const send=type=>new Promise(resolve=>listener({type,provider:'chatgpt'},{id:'fixture',url:'chrome-extension://fixture/options.html'},resolve));
test('F08: configured is not authenticated; validate failures, in-flight and expired status',async()=>{
 state={token:'ctm_'+'a'.repeat(64),endpoint:'http://127.0.0.1:1'};
 let status=await send('status');assert.equal(status.configured,true);assert.equal(status.authenticated,false);assert.equal(status.connected,false);
 mode='invalid';await send('validate');status=await send('status');assert.equal(status.authenticated,false);assert.equal(status.connectionState,'invalid');
 mode='offline';await send('validate');status=await send('status');assert.equal(status.connectionState,'offline');assert.equal(status.connected,false);
 mode='pending';const pending=send('validate');while(!release)await new Promise(resolve=>setTimeout(resolve,0));
 assert.equal((await send('status')).validating,true);release();await pending;
 status=await send('status');assert.equal(status.authenticated,true);assert.equal(status.lastCaptureSucceeded,false);
 state.connectionStatus.checkedAt=Date.now()-6*60*1000;
 status=await send('status');assert.equal(status.authenticated,false);assert.equal(status.connectionState,'stale');
 state.token='ctm_'+'b'.repeat(64);assert.equal((await send('status')).authenticated,false);
});
