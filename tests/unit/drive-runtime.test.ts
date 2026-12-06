import {afterEach,expect,it,vi} from 'vitest';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {randomUUID} from 'node:crypto';
import {DriveOAuth} from '../../server/driveOAuth';
import {DriveTransport} from '../../server/driveTransport';
import {DriveCache} from '../../server/driveCache';
import {driveCachePath} from '../../server/driveRuntime';
import {bindStorage} from '../../server/storageBindings';
import {createGateway} from '../../server/gateway';
import {runCommand,gatewayEnv} from '../../server/cli';
const dirs:string[]=[];
afterEach(()=>{vi.restoreAllMocks();for(const dir of dirs.splice(0))rmSync(dir,{recursive:true,force:true});});
function setup(){
 const home=mkdtempSync(join(tmpdir(),'continuum-drive-runtime-'));dirs.push(home);
 vi.spyOn(DriveOAuth.prototype,'credentials').mockResolvedValue({account_id:'qa',access_token:'test',refresh_token:'test',expires_at:Date.now()+100000,client:{client_id:'test',client_secret:'test'},scope:'https://www.googleapis.com/auth/drive.appdata'});
 vi.spyOn(DriveTransport.prototype,'startCursor').mockResolvedValue('start');
 vi.spyOn(DriveTransport.prototype,'list').mockResolvedValue({files:[]});
 vi.spyOn(DriveTransport.prototype,'changes').mockResolvedValue({changes:[],newStartPageToken:'current'});
 vi.spyOn(DriveTransport.prototype,'allocateId').mockImplementation(async()=>randomUUID());
 const upload=vi.spyOn(DriveTransport.prototype,'upload').mockImplementation(async file_id=>({file_id,persisted:true}));
 return {home,upload};
}
it('initializes a canonical Drive preview and uses its bound credentials instead of a changed default',async()=>{
 const {home,upload}=setup(),ctx={home,cwd:home,env:{},call:async()=>({})};
 await expect(runCommand(['configure-storage','--provider','drive'],ctx)).rejects.toThrow(/approve/);
 const configured=await runCommand(['configure-storage','--provider','drive','--approve'],ctx) as any;
 expect(configured).toMatchObject({provider:'drive',preview:true});
 const env=await gatewayEnv(home,{});expect(env.CONTINUUM_API_URL).toBeUndefined();
 const gateway=createGateway({...env,CONTINUUM_STORAGE_PROVIDER:'supabase',CONTINUUM_TOKEN:'wrong-default'}),session_id=randomUUID(),project_id=configured.project_id;
 expect(await gateway('start_session',{project_id,session_id})).toMatchObject({cloud_persisted:true,pending_remote:false});
 expect(await gateway('publish_progress',{project_id,session_id,base_revision:0,idempotency_key:randomUUID(),progress:{summary:'Saved through canonical Drive'}})).toMatchObject({revision:1,provider:'drive',cloud_persisted:true});
 expect(upload).toHaveBeenCalledTimes(2);
});
it('retains offline writes and denies revoked credentials before any upload',async()=>{
 const {home,upload}=setup(),project_id=randomUUID(),token='ctm_'+'a'.repeat(64),path=driveCachePath(home,'qa');
 const cache=new DriveCache(path,'qa');cache.attach(project_id,'QA',token);cache.close();
 bindStorage(home,project_id,{provider:'drive',token,drive_profile:'default',drive_account:'qa'});
 upload.mockRejectedValue(Error('offline'));
 const gateway=createGateway({CONTINUUM_ROUTING_HOME:home});
 expect(await gateway('start_session',{project_id,session_id:randomUUID()})).toMatchObject({persisted:true,cloud_persisted:false,pending_remote:true,sync_status:{connection:'unavailable'}});
 const reopened=new DriveCache(path,'qa');expect(reopened.status().pending).toBe(1);reopened.local.revoke(token);reopened.close();
 upload.mockClear();
 await expect(gateway('get_project_state',{project_id})).rejects.toThrow(/revoked/);expect(upload).not.toHaveBeenCalled();
});
it('joins only a project discovered in the authorized account and preserves existing bindings',async()=>{
 const {home}=setup(),project_id=randomUUID(),token='ctm_'+'b'.repeat(64),cache=new DriveCache(driveCachePath(home,'qa'),'qa');
 cache.attach(project_id,'Discovered QA',token);cache.close();
 const ctx={home,cwd:home,env:{},call:async()=>({})};
 await expect(runCommand(['drive','join','--project',randomUUID(),'--approve'],ctx)).rejects.toThrow(/not found/);
 expect(await runCommand(['drive','join','--project',project_id,'--approve'],ctx)).toMatchObject({configured:true,project_id});
 await expect(runCommand(['drive','join','--project',project_id,'--approve'],ctx)).rejects.toThrow(/already has canonical/);
});
