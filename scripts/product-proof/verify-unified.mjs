import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

const root=process.cwd();
const reportPath=resolve(root,'artifacts/product-proof/framework-validation.json');
const contractPath=resolve(root,'quality/product-proof-program.json');
const contract=JSON.parse(readFileSync(contractPath,'utf8'));
const checks=[];

for(const phase of contract.phases){
  runGate(phase.id,'structural',phase.structuralGate);
  if(phase.evidenceGate) runGate(phase.id,'material-evidence',phase.evidenceGate);
}

const pp3=readEvidence('artifacts/product-proof/pp3-create-vx-evidence.json');
const pp5Artifact=readEvidence('artifacts/product-proof/pp5-production-artifact-evidence.json');
const pp5Browser=readEvidence('artifacts/product-proof/pp5-browser-evidence.json');
const evidence=[pp3,pp5Artifact,pp5Browser];

const bindingFields=['sourceRevision','workflowRunId','workflowRunAttempt','sourceRepository'];
for(const field of bindingFields){
  const values=new Set(evidence.map((entry)=>entry[field]));
  if(values.size!==1) fail('VX_PRODUCT_PROOF_SPLIT_CONTEXT',`Material evidence disagrees on '${field}': ${[...values].join(', ')}`);
  const value=evidence[0][field];
  if(!value||value==='local-unbound') fail('VX_PRODUCT_PROOF_UNBOUND',`Material evidence is not bound to '${field}'.`);
}
if(process.env.GITHUB_SHA&&pp3.sourceRevision!==process.env.GITHUB_SHA) fail('VX_PRODUCT_PROOF_STALE','Material evidence belongs to another source revision.');
if(process.env.GITHUB_RUN_ID&&pp3.workflowRunId!==process.env.GITHUB_RUN_ID) fail('VX_PRODUCT_PROOF_REUSED','Material evidence belongs to another workflow run.');
if(process.env.GITHUB_RUN_ATTEMPT&&pp3.workflowRunAttempt!==process.env.GITHUB_RUN_ATTEMPT) fail('VX_PRODUCT_PROOF_REUSED','Material evidence belongs to another workflow attempt.');
if(process.env.GITHUB_REPOSITORY&&pp3.sourceRepository!==process.env.GITHUB_REPOSITORY) fail('VX_PRODUCT_PROOF_FOREIGN','Material evidence belongs to another repository.');

if(pp5Browser.expectedCells!==12||pp5Browser.provenCells!==12) fail('VX_PRODUCT_PROOF_PP5_INCOMPLETE',`PP-5 proved ${pp5Browser.provenCells}/12 browser cells.`);
if(pp3.profiles?.length!==4) fail('VX_PRODUCT_PROOF_PP3_INCOMPLETE','PP-3 did not prove four create-vx profiles.');
if(pp5Artifact.projects?.length!==4) fail('VX_PRODUCT_PROOF_PP5_INCOMPLETE','PP-5 did not prove four clean npm consumers.');

const core={
  schema:'vx.framework-product-validation',
  version:1,
  phase:'PP-6',
  status:'passed',
  generatedAt:new Date().toISOString(),
  sourceRevision:pp3.sourceRevision,
  workflowRunId:pp3.workflowRunId,
  workflowRunAttempt:pp3.workflowRunAttempt,
  sourceRepository:pp3.sourceRepository,
  contractDigest:sha256(readFileSync(contractPath)),
  phases:{
    'PP-3':{status:'passed',profiles:4,artifact:'artifacts/product-proof/pp3-create-vx-evidence.json'},
    'PP-5':{status:'passed',projects:4,browserCells:12,packages:pp5Artifact.packages?.length??0,artifacts:['artifacts/product-proof/pp5-production-artifact-evidence.json','artifacts/product-proof/pp5-browser-evidence.json']}
  },
  checks
};
mkdirSync(resolve(root,'artifacts/product-proof'),{recursive:true});
writeFileSync(reportPath,`${JSON.stringify({...core,evidenceDigest:sha256(JSON.stringify(core))},null,2)}\n`);
console.log('\nVX Framework Product Validation');
console.log('────────────────────────────────────────');
console.log('PP-3 create-vx 4/4                   PASS');
console.log('PP-5 production consumers 4/4       PASS');
console.log('PP-5 browser cells 12/12             PASS');
console.log('────────────────────────────────────────');
console.log('RESULT                               PASS');
console.log(`Evidence: ${reportPath.replace(`${root}/`,'')}`);

function runGate(phase,kind,command){
  const [program,...args]=split(command);
  const result=program==='node'
    ? spawnSync(process.execPath,args,{cwd:root,encoding:'utf8',env:process.env})
    : spawnSync(program,args,{cwd:root,encoding:'utf8',env:process.env,shell:true});
  const output=`${result.stdout??''}\n${result.stderr??''}`.trim();
  checks.push({phase,kind,command,status:result.status===0?'passed':'failed',output:output.slice(-4000)});
  if(result.status!==0) fail('VX_PRODUCT_PROOF_GATE_FAILED',`${phase} ${kind} failed.\n${output}`);
}
function readEvidence(path){
  const absolute=resolve(root,path);
  if(!existsSync(absolute)) fail('VX_PRODUCT_PROOF_EVIDENCE_MISSING',`Required material evidence '${path}' is missing.`);
  try{return JSON.parse(readFileSync(absolute,'utf8'));}
  catch(error){fail('VX_PRODUCT_PROOF_EVIDENCE_INVALID',`Evidence '${path}' is invalid JSON: ${error instanceof Error?error.message:String(error)}`);}
}
function fail(code,message){
  console.error(`${code}: ${message}`);
  process.exit(1);
}
function sha256(value){return createHash('sha256').update(value).digest('hex');}
function split(command){return command.match(/(?:[^\s"]+|"[^"]*")+/gu)?.map((part)=>part.replace(/^"|"$/gu,''))??[];}
