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

it("renews a Supabase binding only after a fresh scoped read at the same destination", async () => {
 const { runCommand } = await import("../../server/cli");
 const { randomUUID } = await import("node:crypto");
 const home = mkdtempSync(join(tmpdir(), "continuum-renew-"));
 const project = randomUUID();
 const api_url = "http://127.0.0.1:3102";
 const oldToken = "ctm_" + "a".repeat(64);
 const newToken = "ctm_" + "b".repeat(64);
 try {
  bindStorage(home, project, { provider: "supabase", token: oldToken, api_url });
  let allow = false;
  const context = {
   cwd: home, home, env: { CONTINUUM_API_URL: api_url, CONTINUUM_TOKEN: newToken },
   gatewayFor: (token: string) => {
    expect(token).toBe(newToken);
    return async () => {
     if (!allow) throw Error("Project access denied");
     return { project_id: project, revision: 3 };
    };
   },
  };
  const args = ["sync", "bind", project, "--refresh-credential"];
  await expect(runCommand(args, context)).rejects.toThrow("Project access denied");
  expect(readBinding(home, project)?.token).toBe(oldToken);
  await expect(runCommand(args, { ...context, env: { ...context.env, CONTINUUM_API_URL: "https://other.example" } })).rejects.toThrow(/same storage destination/);
  expect(readBinding(home, project)?.token).toBe(oldToken);
  allow = true;
  await expect(runCommand(args, context)).resolves.toMatchObject({ project_id: project, link: expect.stringContaining("/app/connections?project=") });
  expect(readBinding(home, project)).toMatchObject({provider:"supabase", token:newToken, api_url});
 } finally {
  rmSync(home, {recursive:true, force:true});
 }
});
