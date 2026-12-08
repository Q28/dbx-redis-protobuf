import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { dirname, resolve, delimiter } from 'node:path';
import { fileURLToPath } from 'node:url';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const local=resolve(root,'.tools/go/bin');
const go=existsSync(resolve(local,process.platform==='win32'?'go.exe':'go'))?resolve(local,process.platform==='win32'?'go.exe':'go'):'go';
const env={...process.env,PATH:local+delimiter+process.env.PATH,GOPATH:resolve(root,'.tools/gopath'),GOCACHE:resolve(root,'.tools/gocache'),GOMODCACHE:resolve(root,'.tools/gomodcache')};
function run(command,args,cwd=root){const r=spawnSync(command,args,{cwd,env,stdio:'inherit'});if(r.error)throw r.error;if(r.status!==0)process.exit(r.status??1);}
const task=process.argv[2];
if(task==='dev')env.DBX_PLUGIN_DATA_DIR ??= resolve(root,'.tools/dev-data');
if(task==='test'){run(go,['test','./...'],resolve(root,'backend'));run(go,['vet','./...'],resolve(root,'backend'));run(process.execPath,['--test','tests/input.test.cjs']);}
else if(task==='build'){mkdirSync(resolve(root,'bin'),{recursive:true});run(go,['build','-trimpath','-o',resolve(root,'bin',process.platform==='win32'?'backend.exe':'backend'),'.'],resolve(root,'backend'));}
else if(task==='dev'||task==='package'){
 const cli=resolve(root,'node_modules/@dbx-app/plugin-cli/bin/dbx-plugin.js');
 if(!existsSync(cli))throw new Error('Run npm ci first');
 run(process.execPath,[cli,...(task==='dev'?['dev','--path','.','--port','5190']:['package','.'])]);
} else throw new Error('Use test, build, dev or package');
