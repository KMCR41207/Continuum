import {it,expect} from 'vitest';
import {mkdtemp,mkdir,writeFile,readFile,rm} from 'node:fs/promises';
import {join} from 'node:path';import {tmpdir} from 'node:os';
import {runCommand,gatewayEnv,statePaths} from '../../server/cli';
it('public setup saves only selected storage, clears old login and gates IDE edits',async()=>{
 const home=await mkdtemp(join(tmpdir(),'continuum-public-'));
 try{
 const paths=statePaths(home);await mkdir(paths.dir);await writeFile(paths.token,'old-token');await writeFile(paths.device,'{}');
 const ctx={home,cwd:home,env:{},call:async()=>{throw Error('No network expected');}};
 await expect(runCommand(['setup-ide'],ctx)).rejects.toThrow(/approve/);
 await expect(runCommand(['configure-storage','--url','https://personal.example','--key','sb_secret_private'],ctx)).rejects.toThrow(/publishable/);
 await runCommand(['configure-storage','--url','https://personal.example','--key','sb_publishable_fixture'],ctx);
 const env=await gatewayEnv(home,{});expect(env.CONTINUUM_API_URL).toBeUndefined();expect(env.CONTINUUM_SUPABASE_URL).toBe('https://personal.example');
 await expect(readFile(paths.token)).rejects.toThrow();
 const central=await gatewayEnv(home,{CONTINUUM_API_URL:'https://explicit.example'});expect(central.CONTINUUM_API_URL).toBe('https://explicit.example');
 }finally{expect(home.startsWith(join(tmpdir(),'continuum-public-'))).toBe(true);await rm(home,{recursive:true,force:true});}
});
