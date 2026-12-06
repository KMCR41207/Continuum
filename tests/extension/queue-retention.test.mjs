import {test} from 'node:test';import assert from 'node:assert/strict';
let state={};let listener;
globalThis.chrome={storage:{local:{get:async()=>structuredClone(state),set:async v=>{state={...state,...v};},setAccessLevel:async()=>{}}},runtime:{id:'fixture',getURL:p=>'chrome-extension://fixture/'+p,onMessage:{addListener:fn=>{listener=fn;}},onInstalled:{addListener:()=>{}}},alarms:{create:()=>{},onAlarm:{addListener:()=>{}}}};
const {settings}=await import('../../apps/browser-extension/src/lib/storage.js');
await import('../../apps/browser-extension/src/background.js');
const send=type=>new Promise(resolve=>listener({type},{id:'fixture',url:'chrome-extension://fixture/options.html'},resolve));
test('F06: seven-day expiry removes only offline queue data and makes the removal visible',async()=>{
 state={queue:[{hash:'old',queuedAt:Date.now()-7*86400000-1000},{hash:'new',queuedAt:Date.now()}],sent:['saved'],lastSent:{saved:'saved'}};
 const cfg=await settings();assert.deepEqual(cfg.queue.map(q=>q.hash),['new']);assert.match(cfg.queueNotice,/expired/i);assert.deepEqual(cfg.sent,['saved']);
 await send('clear_queue');assert.deepEqual(state.queue,[]);assert.deepEqual(state.sent,['saved']);
});
