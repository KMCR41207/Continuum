import {it,expect} from 'vitest';import {registerProjectTools} from '../../server/projectTools';import {AgentError} from '../../server/gateway';
it('F11: all sync tools return safe actionable categories without leaking the underlying exception',async()=>{
 const handlers=new Map<string,Function>();let error:Error=new AgentError('private provider response must not appear','unauthorized');
 registerProjectTools({registerTool:(name:string,_spec:unknown,fn:Function)=>handlers.set(name,fn)} as any,async()=>{throw error;});
 for(const [operation,handler] of handlers){
  const result=await handler({project_id:'11111111-1111-4111-8111-111111111111'});
  expect(result.isError).toBe(true);expect(JSON.stringify(result)).not.toContain(error.message);
  expect(JSON.parse(result.content[0].text)).toMatchObject({code:'unauthorized',operation,persistence_acknowledged:false});
 }
 error=new TypeError('private network address');
 expect(JSON.parse((await handlers.get('get_project_state')!({})).content[0].text)).toMatchObject({code:'unavailable'});
});
