import {it,expect} from 'vitest';import {createDatabase,users} from './pgHarness';
it('F06: personal Supabase erasure requires owner, typed confirmation and an unshared workspace',async()=>{
 const h=await createDatabase();
 try{
  const {w,p}=await h.workspace('Erase fixture');await h.as(users.owner);
  const conversation=await h.importConversation(w,p,{platform:'chatgpt',title:'Disposable',messages:[{role:'user',content:'Remember disposable fixture'}]});
  await expect(h.rpc('erase_owned_workspace',[w,'wrong'])).rejects.toThrow(/confirmation/i);
  await h.as(users.outsider);await expect(h.rpc('erase_owned_workspace',[w,w])).rejects.toThrow(/owner/i);
  await h.as(users.owner);await expect(h.rpc('erase_owned_workspace',[w,w])).rejects.toThrow(/shared/i);
  await h.asAdmin();await h.pg.query('delete from public.workspace_members where workspace_id=$1 and user_id=$2',[w,users.member]);
  await h.as(users.outsider);const other=await h.rpc<string>('create_workspace',['Preserved']);
  await h.as(users.owner);expect(await h.rpc('erase_owned_workspace',[w,w])).toMatchObject({erased:true});
  await h.asAdmin();expect((await h.pg.query('select id from public.conversations where id=$1',[conversation.id])).rows).toHaveLength(0);
  expect((await h.pg.query('select id from public.workspaces where id=$1',[other])).rows).toHaveLength(1);
  await h.asAgent();await expect(h.rpc('erase_owned_workspace',[other,other])).rejects.toThrow(/permission denied/i);
 }finally{await h.pg.close();}
},30000);
