import { spawn } from 'node:child_process';
import { resolve } from 'node:path';

const [projectRoot,port]=process.argv.slice(2);
if(!projectRoot||!port)throw new Error('Usage: serve-project.mjs <projectRoot> <port>');
const root=resolve(import.meta.dirname,'../../..');
const npm=process.platform==='win32'?'npm.cmd':'npm';
const child=spawn(npm,['run','preview','--','--host','127.0.0.1','--port',port],{
  cwd:resolve(root,projectRoot),shell:true,stdio:'inherit',env:{...process.env,CI:'true'}
});
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>child.kill(signal));
child.on('exit',(code,signal)=>{
  if(signal)process.kill(process.pid,signal);
  else process.exitCode=code??1;
});
