import {test} from 'node:test';
import assert from 'node:assert/strict';
let state={};let listener;let uploads=0;const installed=[];
globalThis.chrome={storage:{local:{get:async()=>state,set:async value=>{state={...state,...value};},setAccessLevel:async()=>{}}},runtime:{id:"fixture",getURL:path=>"chrome-extension://fixture/"+path,onMessage:{addListener:fn=>{listener=fn;}},onInstalled:{addListener:fn=>{installed.push(fn);}}},alarms:{create:()=>{},onAlarm:{addListener:()=>{}}}};
globalThis.fetch=async()=>{uploads++;return new Response(JSON.stringify({id:'fixture-conversation'}));};
const {settings}=await import('../../apps/browser-extension/src/lib/storage.js');
await import('../../apps/browser-extension/src/background.js');
const send=()=>new Promise(resolve=>listener({type:'capture',automatic:false,messages:[{role:'user',content:'Private fixture'}]}, {id:"fixture",tab:{id:1},url:'https://chatgpt.com/c/fixture'},resolve));
test('F05: credentials alone and legacy prechecked consent cannot authorize capture',async()=>{
 state={token:'fixture-token',endpoint:'http://127.0.0.1:1'};
 const cfg=await settings();
 for(const flag of ['consent','chatgpt','claude','auto','captureFiles'])assert.equal(cfg[flag],false,flag);
 assert.ok((await send()).error);assert.equal(uploads,0);
 state={...state,consent:true,chatgpt:true};
 assert.equal((await settings()).consent,false,'old implicit consent must be reconfirmed');
 assert.ok((await send()).error);assert.equal(uploads,0);
 state={...state,consentRevision:1};
 assert.match((await send()).status,/Saved/);assert.equal(uploads,1);
 state={...state,paused:true};assert.ok((await send()).error);assert.equal(uploads,1);
 state={...state,paused:false,consent:false};assert.ok((await send()).error);assert.equal(uploads,1);
});
test('F05: an update requires reconfirmation even when an older install stored consent=true',async()=>{
 state={token:'fixture-token',endpoint:'http://127.0.0.1:1',consent:true,consentRevision:1,chatgpt:true,auto:true,captureFiles:true};
 for(const handler of installed)await handler({reason:'update'});
 const before=uploads;assert.equal((await settings()).consent,false);assert.ok((await send()).error);assert.equal(uploads,before);
});
