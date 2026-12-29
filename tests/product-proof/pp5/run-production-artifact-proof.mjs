import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:net';
import {
  existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync,
  writeFileSync
} from 'node:fs';
import { basename, relative, resolve } from 'node:path';

const root=resolve(import.meta.dirname,'../../..');
const npm=process.platform==='win32'?'npm.cmd':'npm';
const pnpm=process.platform==='win32'?'pnpm.cmd':'pnpm';
const createVX=resolve(root,'packages/create-vx/bin/create-vx.js');
const temporary=resolve(root,'artifacts/product-proof/pp5-work');
const archives=resolve(root,'artifacts/product-proof/pp5-packages');
const projects=resolve(root,'artifacts/product-proof/pp5-projects');
const evidencePath=resolve(root,'artifacts/product-proof/pp5-production-artifact-evidence.json');
const profiles=[
  {id:'pure-vx',name:'pp5-pure',integration:null},
  {id:'react',name:'pp5-react',integration:'@vx-foundation/react'},
  {id:'vue',name:'pp5-vue',integration:'@vx-foundation/vue'},
  {id:'svelte',name:'pp5-svelte',integration:'@vx-foundation/svelte'}
];
const forbiddenRegistry=/https?:\/\/registry\.npmjs\.org\/@vx-foundation(?:%2f|\/)/iu;

assertCommand(npm,['--version'],'VX_PP5_NPM_REQUIRED');
assertCommand(pnpm,['--version'],'VX_PP5_PNPM_REQUIRED');
for(const path of [createVX,resolve(root,'packages/create-vx/dist/index.js'),resolve(root,'packages/core/dist/cli/cli.js')]){
  assert.ok(existsSync(path),`VX_PP5_BUILD_REQUIRED: '${relative(root,path)}' is missing.`);
}

rmSync(temporary,{recursive:true,force:true});
rmSync(archives,{recursive:true,force:true});
rmSync(projects,{recursive:true,force:true});
mkdirSync(temporary,{recursive:true});
mkdirSync(archives,{recursive:true});
mkdirSync(projects,{recursive:true});

const packed=packPublicWorkspacePackages();
assert.ok(packed.has('@vx-foundation/create-vx'),'VX_PP5_PACKAGE_MISSING: create-vx tarball is required.');
assert.ok(packed.has('@vx-foundation/core'),'VX_PP5_PACKAGE_MISSING: CLI tarball is required.');
for(const integration of ['@vx-foundation/react','@vx-foundation/vue','@vx-foundation/svelte']){
  assert.ok(packed.has(integration),`VX_PP5_PACKAGE_MISSING: ${integration} tarball is required.`);
}

const results=[];
for(const profile of profiles){
  const projectRoot=resolve(projects,profile.name);
  createProject(profile,projectRoot);
  const generatedManifestBefore=JSON.parse(readFileSync(resolve(projectRoot,'package.json'),'utf8'));
  validateGeneratedManifest(profile,generatedManifestBefore);

  rewriteVXDependenciesToTarballs(projectRoot,packed);
  const manifestAfter=JSON.parse(readFileSync(resolve(projectRoot,'package.json'),'utf8'));
  const directVX=collectVXDependencies(manifestAfter);
  assert.ok(directVX.length>0,`VX_PP5_PROJECT_INVALID: ${profile.id} has no VX dependency after rewrite.`);
  for(const [name,spec] of directVX){
    assert.ok(spec.startsWith('file:'),`VX_PP5_NON_ARTIFACT_DEPENDENCY: ${profile.id}#${name}=${spec}`);
  }

  // Materialize every public VX tarball as a local top-level dependency for installation only.
  // This prevents npm from satisfying transitive @vx-foundation ranges from the public registry.
  // The generated consumer manifest is restored immediately after installation so the project contract
  // remains exactly what create-vx emitted plus direct tarball rewrites.
  const consumerManifest=JSON.parse(readFileSync(resolve(projectRoot,'package.json'),'utf8'));
  const installManifest=structuredClone(consumerManifest);
  installManifest.devDependencies={...(installManifest.devDependencies??{})};
  for(const [name,entry] of packed){
    if(!installManifest.dependencies?.[name]&&!installManifest.devDependencies?.[name]&&!installManifest.optionalDependencies?.[name]){
      installManifest.devDependencies[name]=`file:${entry.path}`;
    }
  }
  writeFileSync(resolve(projectRoot,'package.json'),`${JSON.stringify(installManifest,null,2)}\n`);
  run(npm,['install','--ignore-scripts','--no-audit','--no-fund','--package-lock=true'],projectRoot,'VX_PP5_NPM_INSTALL_FAILED');
  writeFileSync(resolve(projectRoot,'package.json'),`${JSON.stringify(consumerManifest,null,2)}\n`);

  const lock=readFileSync(resolve(projectRoot,'package-lock.json'),'utf8');
  if(forbiddenRegistry.test(lock)) throw new Error(`VX_PP5_REGISTRY_LEAK: ${profile.id} package-lock resolved @vx-foundation from the public npm registry.`);
  for(const {name,path} of packed.values()){
    if(!lock.includes(`node_modules/${name}`)) throw new Error(`VX_PP5_TARBALL_NOT_INSTALLED: ${profile.id} is missing installed package '${name}'.`);
    verifyInstalledVersion(projectRoot,name,path);
  }

  for(const script of ['doctor','check','lint','test','build']){
    run(npm,['run',script],projectRoot,`VX_PP5_SCRIPT_FAILED:${profile.id}:${script}`);
  }

  const preview=await verifyPreview(projectRoot);
  results.push({
    profile:profile.id,
    project:profile.name,
    generatedManifest:generatedManifestBefore,
    installedDirectVX:Object.fromEntries(directVX),
    buildPassed:true,
    preview,
    lockfileSha256:sha256(readFileSync(resolve(projectRoot,'package-lock.json'))),
    installedPackageCount:packed.size
  });
}

const packageEvidence=[...packed.values()].map(({name,path,sha256:archiveSha256,sha512,version})=>({
  name,version,path:relative(root,path).replaceAll('\\','/'),sha256:archiveSha256,sha512
})).sort((a,b)=>a.name.localeCompare(b.name));

const browserState={
  schema:'vx.production-artifact-browser-state',version:1,
  projects:results.map((entry)=>({
    profile:entry.profile,
    root:relative(root,resolve(projects,entry.project)).replaceAll('\\','/'),
    port:{'pure-vx':4321,'react':4322,'vue':4323,'svelte':4324}[entry.profile]
  }))
};
writeFileSync(resolve(root,'artifacts/product-proof/pp5-browser-state.json'),`${JSON.stringify(browserState,null,2)}\n`);

const core={
  schema:'vx.production-artifact-product-proof',
  version:1,
  phase:'PP-5',
  status:'passed',
  generatedAt:new Date().toISOString(),
  sourceRevision:process.env.GITHUB_SHA??'local-unbound',
  workflowRunId:process.env.GITHUB_RUN_ID??'local-unbound',
  workflowRunAttempt:process.env.GITHUB_RUN_ATTEMPT??'local-unbound',
  sourceRepository:process.env.GITHUB_REPOSITORY??'local-unbound',
  consumerPackageManager:'npm',
  packageProducer:'pnpm pack',
  registryIsolation:'no @vx-foundation resolution from registry.npmjs.org',
  packages:packageEvidence,
  projects:results
};
writeFileSync(evidencePath,`${JSON.stringify({...core,evidenceDigest:sha256(JSON.stringify(core))},null,2)}\n`);
console.log(`VX PP-5 production artifact proof passed: ${packed.size} tarballs installed with npm into ${profiles.length} generated projects.`);

function packPublicWorkspacePackages(){
  const output=new Map();
  for(const directory of publicPackageDirectories()){
    const manifest=JSON.parse(readFileSync(resolve(directory,'package.json'),'utf8'));
    const before=new Set(readdirSync(archives));
    run(pnpm,['pack','--pack-destination',archives],directory,`VX_PP5_PACK_FAILED:${manifest.name}`);
    const emitted=readdirSync(archives).find((name)=>name.endsWith('.tgz')&&!before.has(name));
    assert.ok(emitted,`VX_PP5_PACK_FAILED: no tarball emitted for ${manifest.name}.`);
    const source=resolve(archives,emitted);
    const unique=`${manifest.name.replace(/[@/]/gu,'-')}-${emitted}`;
    const target=resolve(archives,unique);
    renameSync(source,target);
    const bytes=readFileSync(target);
    const packedManifest=readPackedManifest(target);
    assert.equal(packedManifest.name,manifest.name,`VX_PP5_ARTIFACT_IDENTITY_MISMATCH: ${manifest.name}`);
    assert.equal(packedManifest.version,manifest.version,`VX_PP5_ARTIFACT_VERSION_MISMATCH: ${manifest.name}`);
    assertNoWorkspaceProtocol(packedManifest,manifest.name);
    output.set(manifest.name,{
      name:manifest.name,version:manifest.version,path:target,
      sha256:sha256(bytes),sha512:createHash('sha512').update(bytes).digest('hex')
    });
  }
  return output;
}

function publicPackageDirectories(){
  const result=[root];
  for(const parent of ['packages','apps']){
    const directory=resolve(root,parent);
    for(const entry of readdirSync(directory,{withFileTypes:true})){
      if(!entry.isDirectory())continue;
      const packageRoot=resolve(directory,entry.name);
      const manifestPath=resolve(packageRoot,'package.json');
      if(!existsSync(manifestPath))continue;
      const manifest=JSON.parse(readFileSync(manifestPath,'utf8'));
      if(!manifest.private)result.push(packageRoot);
    }
  }
  return result.sort((a,b)=>a.localeCompare(b));
}

function createProject(profile,projectRoot){
  const result=spawnSync(process.execPath,[
    createVX,'create',basename(projectRoot),
    '--template','starter','--package-manager','npm',
    '--external-framework',profile.id,'--yes'
  ],{cwd:projects,encoding:'utf8',env:{...process.env,NO_COLOR:'1'}});
  assert.equal(result.status,0,`VX_PP5_CREATE_FAILED: ${profile.id}\n${result.stdout}\n${result.stderr}`);
}

function validateGeneratedManifest(profile,manifest){
  assert.equal(manifest.packageManager,'npm@10.8.0',`VX_PP5_PACKAGE_MANAGER_INVALID: ${profile.id}`);
  const all={...(manifest.dependencies??{}),...(manifest.devDependencies??{})};
  const integrations=['@vx-foundation/react','@vx-foundation/vue','@vx-foundation/svelte'].filter((name)=>all[name]);
  if(profile.integration) assert.deepEqual(integrations,[profile.integration],`VX_PP5_INTEGRATION_INVALID: ${profile.id}`);
  else assert.deepEqual(integrations,[],`VX_PP5_PURE_VX_CONTAMINATION`);
  for(const name of ['react','react-dom','vue','svelte','@vitejs/plugin-react','@vitejs/plugin-vue','@sveltejs/vite-plugin-svelte']){
    assert.equal(all[name],undefined,`VX_PP5_EXTERNAL_ASSEMBLY_VIOLATION: ${profile.id} directly depends on ${name}.`);
  }
}

function rewriteVXDependenciesToTarballs(projectRoot,packages){
  const path=resolve(projectRoot,'package.json');
  const manifest=JSON.parse(readFileSync(path,'utf8'));
  for(const field of ['dependencies','devDependencies','optionalDependencies']){
    for(const name of Object.keys(manifest[field]??{})){
      const archive=packages.get(name);
      if(archive)manifest[field][name]=`file:${archive.path}`;
    }
  }
  writeFileSync(path,`${JSON.stringify(manifest,null,2)}\n`);
}

function collectVXDependencies(manifest){
  const values=[];
  for(const field of ['dependencies','devDependencies','optionalDependencies']){
    for(const [name,spec] of Object.entries(manifest[field]??{})){
      if(name.startsWith('@vx-foundation/'))values.push([name,String(spec)]);
    }
  }
  return values.sort(([a],[b])=>a.localeCompare(b));
}

function readPackedManifest(archive){
  const result=spawnSync('tar',['-xOf',archive,'package/package.json'],{encoding:'utf8'});
  assert.equal(result.status,0,`VX_PP5_PACKED_MANIFEST_READ_FAILED: ${archive}\n${result.stderr}`);
  return JSON.parse(result.stdout);
}

function assertNoWorkspaceProtocol(manifest,name){
  for(const field of ['dependencies','devDependencies','peerDependencies','optionalDependencies']){
    for(const [dep,spec] of Object.entries(manifest[field]??{})){
      if(String(spec).startsWith('workspace:')) throw new Error(`VX_PP5_WORKSPACE_PROTOCOL_LEAK: ${name}#${field}.${dep}=${spec}`);
    }
  }
}

function verifyInstalledVersion(projectRoot,name,archivePath){
  const installed=JSON.parse(readFileSync(resolve(projectRoot,'node_modules',...name.split('/'),'package.json'),'utf8'));
  const packed=readPackedManifest(archivePath);
  assert.equal(installed.name,packed.name,`VX_PP5_INSTALLED_IDENTITY_MISMATCH: ${name}`);
  assert.equal(installed.version,packed.version,`VX_PP5_INSTALLED_VERSION_MISMATCH: ${name}`);
}

async function verifyPreview(projectRoot){
  const port=await freePort();
  const child=spawn(npm,['run','preview','--','--host','127.0.0.1','--port',String(port)],{
    cwd:projectRoot,env:{...process.env,CI:'true'},stdio:['ignore','pipe','pipe'],shell:true,
    // Outside Windows the server gets a process group of its own, so that all of it can be ended.
    detached:process.platform!=='win32'
  });
  let output='';
  child.stdout?.on('data',(chunk)=>{output+=String(chunk);});
  child.stderr?.on('data',(chunk)=>{output+=String(chunk);});
  try{
    await waitFor(async()=>{
      try{return (await fetch(`http://127.0.0.1:${port}/`)).status<500;}catch{return false;}
    },30_000);
    const response=await fetch(`http://127.0.0.1:${port}/`);
    assert.ok(response.ok,`VX_PP5_PREVIEW_FAILED: ${response.status}\n${output}`);
    assert.match(response.headers.get('content-type')??'',/text\/html/u,'VX_PP5_PREVIEW_CONTENT_TYPE');
    const html=await response.text();
    assert.ok(html.trim().length>100,'VX_PP5_PREVIEW_BLANK: preview HTML is unexpectedly small.');
    return {port,status:response.status,htmlSha256:sha256(html)};
  }finally{
    await stopChild(child);
  }
}

function run(executable,args,cwd,code){
  const result=spawnSync(executable,args,{cwd,encoding:'utf8',shell:true,env:{...process.env,CI:'true'}});
  assert.equal(result.status,0,`${code}\n${executable} ${args.join(' ')}\n${result.stdout}\n${result.stderr}`);
  return result;
}

function assertCommand(executable,args,code){
  const result=spawnSync(executable,args,{encoding:'utf8',shell:true});
  assert.equal(result.status,0,`${code}: '${executable}' is unavailable.`);
}

function freePort(){
  return new Promise((resolvePort,reject)=>{
    const server=createServer();
    server.once('error',reject);
    server.listen(0,'127.0.0.1',()=>{
      const address=server.address();
      const port=typeof address==='object'&&address?address.port:0;
      server.close((error)=>error?reject(error):resolvePort(port));
    });
  });
}
async function waitFor(predicate,timeoutMs){
  const deadline=Date.now()+timeoutMs;
  while(Date.now()<deadline){
    if(await predicate())return;
    await new Promise((resolveDelay)=>setTimeout(resolveDelay,100));
  }
  throw new Error(`VX_PP5_PREVIEW_TIMEOUT: timed out after ${timeoutMs} ms.`);
}
// The server is started through a shell and npm, so the process that serves is a grandchild. A
// signal to the shell alone left it running, and its open output kept this script from finishing.
async function stopChild(child){
  const running=()=>child.exitCode===null&&child.signalCode===null;
  if(process.platform==='win32'){
    if(running()&&child.pid)spawnSync('taskkill',['/pid',String(child.pid),'/f','/t'],{stdio:'ignore'});
  }else if(child.pid){
    const signalGroup=(signal)=>{try{process.kill(-child.pid,signal);}catch{if(running())child.kill(signal);}};
    signalGroup('SIGTERM');
    await Promise.race([
      new Promise((resolveDone)=>{if(running())child.once('exit',resolveDone);else resolveDone();}),
      new Promise((resolveDone)=>setTimeout(resolveDone,2000))
    ]);
    signalGroup('SIGKILL');
  }
  child.stdout?.destroy();
  child.stderr?.destroy();
}
function sha256(value){return createHash('sha256').update(value).digest('hex');}
