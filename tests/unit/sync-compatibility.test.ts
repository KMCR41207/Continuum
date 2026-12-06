import {it,expect} from 'vitest';
import {createDatabase,users} from './pgHarness';

it('F04: rejects pre-021 storage and checks every synchronization prerequisite',async()=>{
 const h=await createDatabase();
 try {
  await h.as(users.owner);
  expect(await h.rpc('personal_storage_status')).toMatchObject({compatible:true});
  await h.asAdmin();
  for(const removal of [
   'drop function public.agent_project_request(text,text,jsonb)',
   'drop table public.project_updates',
   'drop table public.agent_sessions cascade',
   'alter table public.projects drop column sync_revision',
   'alter table public.project_updates disable row level security',
   'alter table public.agent_sessions disable row level security',
  ]) {
   await h.pg.exec('begin');
   await h.pg.exec(removal);
   await h.as(users.owner);
   expect((await h.rpc('personal_storage_status')).compatible,removal).toBe(false);
   await h.asAdmin();await h.pg.exec('rollback');
  }
  await h.pg.exec('drop function public.agent_project_request(text,text,jsonb);drop table public.project_updates;drop table public.agent_sessions;alter table public.projects drop column sync_revision');
  await h.as(users.owner);
  expect(await h.rpc('personal_storage_status')).toMatchObject({compatible:false});
 } finally {await h.pg.close();}
},30000);
