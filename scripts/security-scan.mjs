import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';

// Findings never contain matched values or source excerpts.
export function scanText(path,text){
 const hits=[];
 const add=(kind,value,index)=>hits.push({path,line:text.slice(0,index).split('\n').length,kind,fingerprint:createHash('sha256').update(value).digest('hex').slice(0,12)});
 for(const match of text.matchAll(/\b(?:ctm_[a-f0-9]{64}|sb_secret_[A-Za-z0-9_-]{25,}|ghp_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{50,})\b/g)){
  if(match[0].startsWith('ctm_')&&new Set(match[0].slice(4)).size<5)continue; // obvious deterministic test fixture
  add('credential',match[0],match.index);
 }
 for(const match of text.matchAll(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{20,}/g)){
  try{if(JSON.parse(Buffer.from(match[0].split('.')[1],'base64url')).role==='service_role')add('privileged-jwt',match[0],match.index);}catch{}
 }
 for(const match of text.matchAll(/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----\r?\n[A-Za-z0-9+/=]{16,}/g))add('private-key',match[0],match.index);
 return hits;
}
export function scanRepository(staged=false){
 const git=args=>execFileSync('git',args,{encoding:'utf8',maxBuffer:32*1024*1024,windowsHide:true,stdio:['ignore','pipe','pipe']});
 const files=git(staged?['diff','--cached','--name-only','--diff-filter=ACM','-z']:['ls-files','-z']).split('\0').filter(Boolean);
 return files.filter(path=>/(?:\.(?:[cm]?js|tsx?|json|md|txt|toml|ya?ml|ini|sql|sh|ps1)|(?:^|\/)\.env[^/]*)$/i.test(path)).flatMap(path=>scanText(path,git(['show',staged?`:${path}`:`HEAD:${path}`])));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{const findings=scanRepository(process.argv.includes('--staged'));console.log(JSON.stringify({findings},null,2));if(findings.length)process.exitCode=1;}
 catch{console.error('Secret scan could not complete. No values were printed.');process.exitCode=1;}
}
