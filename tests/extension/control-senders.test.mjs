import {test} from 'node:test';
import assert from 'node:assert/strict';
let listener;let state={};let requests=0;
globalThis.chrome={storage:{local:{get:async()=>state,set:async v=>{state={...state,...v};},setAccessLevel:async()=>{}}},runtime:{id:'fixture',getURL:path=>'chrome-extension://fixture/'+path,onMessage:{addListener:fn=>{listener=fn;}},onInstalled:{addListener:()=>{}}},alarms:{create:()=>{},onAlarm:{addListener:()=>{}}}};
globalThis.fetch=async()=>{requests++;return new Response('{}');};
await import('../../apps/browser-extension/src/background.js');
const send=(message,sender)=>new Promise(resolve=>listener(message,sender,resolve));
test('F09: every control message rejects absent, foreign and content-script senders',async()=>{
 for(const type of ['set_project','flush','validate','clear_queue','disconnect','erase_extension_data','status','unknown'])for(const sender of [{},{id:'other',url:'chrome-extension://fixture/options.html'},{id:'fixture',url:'https://attacker.test/options.html'}]){
  assert.match((await send({type,project:'unauthorized'},sender)).error,/sender|message/i);
 }
 for(const type of ['set_project','flush','validate','clear_queue','disconnect','erase_extension_data'])assert.match((await send({type,project:'unauthorized'},{id:'fixture',tab:{id:1},url:'https://chatgpt.com/c/a'})).error,/sender/i);
 assert.equal(state.project,undefined);assert.equal(requests,0);
 const trusted={id:'fixture',url:'chrome-extension://fixture/options.html'};
 assert.equal((await send({type:'set_project',project:'allowed'},trusted)).ok,true);
 assert.equal(state.project,'allowed');
 assert.match((await send(null,trusted)).error,/message/i);
});
