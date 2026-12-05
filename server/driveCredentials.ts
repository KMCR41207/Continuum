import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
export interface CredentialStore {get(account:string):Promise<string|null>;set(account:string,value:string):Promise<void>;delete(account:string):Promise<void>;}
function execute(command:string,args:string[],input?:string){
 return new Promise<string>((resolve,reject)=>{
  const child=spawn(command,args,{windowsHide:true,stdio:['pipe','pipe','pipe']});let output='';
  const timer=setTimeout(()=>child.kill(),15000);
  child.stdout.on('data',chunk=>{output+=String(chunk);if(output.length>16000)child.kill();});child.stderr.resume();
  child.on('error',()=>{clearTimeout(timer);reject(Error('Secure OS credential store unavailable'));});
  child.on('exit',code=>{clearTimeout(timer);code===0?resolve(output.trim()):reject(Error('Secure OS credential store unavailable'));});
  child.stdin.on('error',()=>{});child.stdin.end(input??'');
 });
}
export function osDriveCredentials(os=process.platform):CredentialStore{
 const valid=(account:string)=>{if(!/^[a-zA-Z0-9_-]{1,100}$/.test(account))throw Error('Invalid credential account');};
 const windows=async(operation:string,account:string,value?:string)=>execute('powershell.exe',['-NoProfile','-NonInteractive','-File',fileURLToPath(new URL('../scripts/drive-credential-store.ps1',import.meta.url))],JSON.stringify({operation,account,value}));
 return {
  async get(account){valid(account);let raw:string;
   if(os==='win32')raw=await windows('get',account);
   else if(os==='darwin')raw=await execute('/usr/bin/security',['find-generic-password','-a',account,'-s','Continuum Drive','-w']);
   else if(os==='linux')raw=await execute('secret-tool',['lookup','service','continuum-drive','account',account]);
   else throw Error('Unsupported OS credential store');
   return raw ? os==='darwin'?Buffer.from(raw,'base64url').toString('utf8'):raw : null;
  },
  async set(account,value){valid(account);if(Buffer.byteLength(value)>4500)throw Error('Credential exceeds secure storage size');
   if(os==='win32')await windows('set',account,value);
   else if(os==='darwin'){
    const encoded=Buffer.from(value).toString('base64url');
    await execute('/usr/bin/security',['-i'],`add-generic-password -U -a ${account} -s "Continuum Drive" -w ${encoded}\n`);
   }else if(os==='linux')await execute('secret-tool',['store','--label=Continuum Drive','service','continuum-drive','account',account],value);
   else throw Error('Unsupported OS credential store');
  },
  async delete(account){valid(account);
   if(os==='win32')await windows('delete',account);
   else if(os==='darwin')await execute('/usr/bin/security',['delete-generic-password','-a',account,'-s','Continuum Drive']);
   else if(os==='linux')await execute('secret-tool',['clear','service','continuum-drive','account',account]);
   else throw Error('Unsupported OS credential store');
  }
 };
}
