import {execFileSync,spawnSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
export function assertChromaIsolation(config){
 for(const service of Object.values(config.services||{})){
  if(!String(service.image||'').startsWith('chromadb/chroma:'))continue;
  if(service.ports?.length||service.network_mode||service.privileged||service.networks==null)throw Error('Chroma must have no published ports, host network or privileged mode');
  const names=Array.isArray(service.networks)?service.networks:Object.keys(service.networks);
  if(!names.length||names.some(name=>config.networks?.[name]?.internal!==true))throw Error('Chroma requires internal networks only');
 }
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{
  const config=JSON.parse(execFileSync('docker',['compose','config','--format','json'],{encoding:'utf8',windowsHide:true,stdio:['ignore','pipe','pipe']}));
  assertChromaIsolation(config);
  const args=process.argv.slice(2);
  if(!args.length||args[0]==='check')console.log('Resolved Compose Chroma isolation check passed; no service started.');
  else if(args[0]==='up'){const result=spawnSync('docker',['compose',...args],{stdio:'inherit',windowsHide:true});process.exitCode=result.status??1;}
  else throw Error('Use check or up with the existing Compose configuration');
 }catch{console.error('Chroma isolation check failed or Docker configuration unavailable. Nothing started.');process.exitCode=1;}
}
