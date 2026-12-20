import {stripTypeScriptTypes} from 'node:module';
import {readFile,writeFile,mkdir,copyFile} from 'node:fs/promises';
import {resolve,relative,dirname,join} from 'node:path';
const args=process.argv.slice(2);
if(args.length && (args.length!==2||args[0]!=='--version'||!/^\d+\.\d+\.\d+$/.test(args[1])))
 throw Error('Use node scripts/build-runtime.mjs [--version MAJOR.MINOR.PATCH]');
const version=args[1]??'0.3.0';
const root=resolve('.');
const out=resolve(args.length?`artifacts/npm-runtime-${version}`:'artifacts/npm-runtime');
const seen=new Set();
async function compile(path){
 path=resolve(path);if(seen.has(path))return;seen.add(path);
 const source=await readFile(path,'utf8');
 for(const match of source.matchAll(/(?:from\s*|import\s*\()\s*["'](\.[^"']+)["']/g)){
  let dependency=resolve(dirname(path),match[1]);if(!dependency.endsWith('.ts'))dependency+='.ts';await compile(dependency);
 }
 const code=stripTypeScriptTypes(source,{mode:'transform'}).replace(/((?:from\s*|import\s*\()\s*["'])(\.[^"']+)(["'])/g,(_,a,b,c)=>a+(b.endsWith('.ts')?b.slice(0,-3)+'.js':b.endsWith('.js')?b:b+'.js')+c);
 const target=join(out,relative(root,path).replace(/\.ts$/,'.js'));await mkdir(dirname(target),{recursive:true});await writeFile(target,code);
}
await compile('server/cli.ts');await compile('server/kiro-mcp.ts');
await mkdir(join(out,'scripts'),{recursive:true});
for(const file of ['project-sync-hook.mjs','setup-project-sync.mjs'])await writeFile(join(out,'scripts',file),(await readFile(join('scripts',file),'utf8')).replaceAll('server/cli.ts','server/cli.js'));
await copyFile('scripts/drive-credential-store.ps1',join(out,'scripts','drive-credential-store.ps1'));
const dependencies={};for(const k of ['@modelcontextprotocol/client','@modelcontextprotocol/server','zod'])dependencies[k]=JSON.parse(await readFile(join('node_modules',k,'package.json'),'utf8')).version;
await writeFile(join(out,'package.json'),JSON.stringify({name:'@manicharan.reddy/continuum',version,description:'Scoped Continuum CLI and MCP synchronization',type:'module',license:'SEE LICENSE IN LICENSE.md',bin:{continuum:'server/cli.js'},engines:{node:'>=22.16.0'},files:['server','src','scripts','README.md','LICENSE.md','THIRD_PARTY_NOTICES.md'],dependencies,publishConfig:{access:'public'},repository:{type:'git',url:'https://github.com/KMCR41207/Continuum.git'}},null,2));
const readme=await readFile('docs/npm-README.md','utf8');
const releaseNotes=args.length
 ? readme.replace('Version 0.3.0',`Version ${version}`)
     .replace('npm install -g @manicharan.reddy/continuum@0.3.0',`npm install -g @manicharan.reddy/continuum@${version}`)
     .replace('## Install and connect',`## Local storage setup\n\nInstall the package, then run \`continuum storage bridge --setup --origin https://continuum.stackweb.net --approve --write --review --open\`. The browser opens with a one-time code pre-filled. Click Connect selected storage and keep the terminal running. If the browser does not open, copy the pairing_code value from the terminal output into the Local setup page within five minutes.\n\n## Install and connect`)
 : readme;
await writeFile(join(out,'README.md'),releaseNotes);
await copyFile('LICENSE.md',join(out,'LICENSE.md'));
await copyFile('THIRD_PARTY_NOTICES.md',join(out,'THIRD_PARTY_NOTICES.md'));
console.log(`Prepared ${seen.size} compiled modules. Not published.`);
