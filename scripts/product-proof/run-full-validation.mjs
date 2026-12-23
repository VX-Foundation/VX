import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

const root=process.cwd();
const pnpm=process.platform==='win32'?'pnpm.cmd':'pnpm';
const sourceRevision=process.env.GITHUB_SHA ?? resolveLocalRevision();
const sourceRepository=process.env.GITHUB_REPOSITORY ?? 'local/vx-working-tree';
const workflowRunId=process.env.GITHUB_RUN_ID ?? `local-${Date.now()}-${randomUUID().slice(0,8)}`;
const workflowRunAttempt=process.env.GITHUB_RUN_ATTEMPT ?? '1';
const env={...process.env,GITHUB_SHA:sourceRevision,GITHUB_REPOSITORY:sourceRepository,GITHUB_RUN_ID:workflowRunId,GITHUB_RUN_ATTEMPT:workflowRunAttempt,CI:process.env.CI??'true'};

mkdirSync(resolve(root,'artifacts/product-proof'),{recursive:true});
writeFileSync(resolve(root,'artifacts/product-proof/validation-context.json'),`${JSON.stringify({
  schema:'vx.product-proof-validation-context',version:1,
  sourceRevision,sourceRepository,workflowRunId,workflowRunAttempt,
  mode:process.env.GITHUB_ACTIONS==='true'?'github-actions':'local',
  generatedAt:new Date().toISOString()
},null,2)}\n`);

const steps=[
  ['Structural PP-3/PP-5 contracts',['verify:product-proof-contracts']],
  ['Build current workspace',['build']],
  ['Generate and prove create-vx projects',['product-proof:pp3']],
  ['Install Playwright browser engines',['--filter','@vx-foundation/tests','exec','playwright','install','chromium','firefox','webkit']],
  ['Pack/install current artifacts and build consumers',['product-proof:pp5:prepare']],
  ['Run PP-5 consumer browser matrix',['product-proof:pp5:browser']],
  ['Verify PP-5 evidence',['product-proof:pp5:evidence']],
  ['Unify PP-3/PP-5 evidence',['product-proof:pp6:evidence']]
];

console.log('\nVX Full Framework Validation');
console.log(`revision: ${sourceRevision}`);
console.log(`run:      ${workflowRunId}`);
console.log('──────────────────────────────────────────────────────────────────────');
for(const [label,args] of steps){
  process.stdout.write(`\n▶ ${label}\n`);
  const result=spawnSync(pnpm,args,{cwd:root,stdio:'inherit',shell:true,env});
  if(result.status!==0){
    console.error(`\nVX_FRAMEWORK_VALIDATION_FAILED: '${label}' failed.`);
    console.error('No unified PASS evidence was issued.');
    process.exit(result.status??1);
  }
}
console.log('\nVX framework validation completed with material evidence.');

function resolveLocalRevision(){
  const git=spawnSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'});
  if(git.status===0&&/^[a-f0-9]{40}$/u.test(git.stdout.trim())) return git.stdout.trim();
  const files=['package.json','pnpm-lock.yaml','version.json'].filter((name)=>existsSync(resolve(root,name)));
  const hash=createHash('sha256');
  for(const file of files) hash.update(readFileSync(resolve(root,file)));
  return `local-source-${hash.digest('hex')}`;
}
