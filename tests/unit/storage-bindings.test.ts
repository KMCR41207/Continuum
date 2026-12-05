import {it,expect} from 'vitest';
import {mkdtempSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {bindStorage,readBinding} from '../../server/storageBindings';import {LocalStorage,localStoragePath} from '../../server/localStorage';import {createGateway} from '../../server/gateway';
it('preserves project storage across runtime selection changes and refuses silent reassignment',async()=>{
 const home=mkdtempSync(join(tmpdir(),'continuum-bindings-')),s=new LocalStorage(localStoragePath(home));
 try{
  const token='ctm_'+'a'.repeat(64),project=s.createProject('Bound project',token);
  bindStorage(home,project,{provider:'local',token});
  bindStorage(home,project,{provider:'local',token});
  expect(()=>bindStorage(home,project,{provider:'supabase',token})).toThrow(/canonical/);
  expect(()=>readBinding(home,'../private')).toThrow(/UUID/);
  const call=createGateway({CONTINUUM_ROUTING_HOME:home,CONTINUUM_BOUND_PROJECT:project,CONTINUUM_SUPABASE_URL:'https://unused.example',CONTINUUM_SUPABASE_KEY:'unused',CONTINUUM_TOKEN:'wrong'});
  expect(await call('get_project_state',{project_id:project})).toMatchObject({revision:0});
  expect(await call('list_projects')).toEqual([expect.objectContaining({id:project})]);
 }finally{s.close();rmSync(home,{recursive:true,force:true});}
});
