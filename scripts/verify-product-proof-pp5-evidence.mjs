import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root=process.cwd();
const artifactPath=resolve(root,'artifacts/product-proof/pp5-production-artifact-evidence.json');
const browserPath=resolve(root,'artifacts/product-proof/pp5-browser-evidence.json');
for(const [path,code] of [[artifactPath,'VX_PP5_ARTIFACT_EVIDENCE_MISSING'],[browserPath,'VX_PP5_BROWSER_EVIDENCE_MISSING']]){
  if(!existsSync(path))throw new Error(`${code}: '${path.replace(`${root}/`,'')}' does not exist.`);
}
const artifact=JSON.parse(readFileSync(artifactPath,'utf8'));
const browser=JSON.parse(readFileSync(browserPath,'utf8'));
const sha256=(value)=>createHash('sha256').update(value).digest('hex');

if(artifact.schema!=='vx.production-artifact-product-proof'||artifact.version!==1||artifact.phase!=='PP-5'||artifact.status!=='passed')
  throw new Error('VX_PP5_ARTIFACT_EVIDENCE_INVALID: production artifact evidence is not passing.');
if(browser.schema!=='vx.production-artifact-browser-evidence'||browser.version!==1||browser.phase!=='PP-5'||browser.status!=='passed')
  throw new Error('VX_PP5_BROWSER_EVIDENCE_INVALID: browser evidence is not passing.');

for(const [name,evidence] of [['artifact',artifact],['browser',browser]]){
  for(const field of ['sourceRevision','workflowRunId','workflowRunAttempt','sourceRepository']){
    if(!evidence[field]||evidence[field]==='local-unbound')throw new Error(`VX_PP5_EVIDENCE_UNBOUND: ${name} evidence is not bound to '${field}'.`);
  }
  if(process.env.GITHUB_SHA&&evidence.sourceRevision!==process.env.GITHUB_SHA)throw new Error(`VX_PP5_EVIDENCE_STALE: ${name} source revision differs.`);
  if(process.env.GITHUB_RUN_ID&&evidence.workflowRunId!==process.env.GITHUB_RUN_ID)throw new Error(`VX_PP5_EVIDENCE_REUSED: ${name} workflow run differs.`);
  if(process.env.GITHUB_RUN_ATTEMPT&&evidence.workflowRunAttempt!==process.env.GITHUB_RUN_ATTEMPT)throw new Error(`VX_PP5_EVIDENCE_REUSED: ${name} workflow attempt differs.`);
  if(process.env.GITHUB_REPOSITORY&&evidence.sourceRepository!==process.env.GITHUB_REPOSITORY)throw new Error(`VX_PP5_EVIDENCE_FOREIGN: ${name} repository differs.`);
  const core={...evidence};delete core.evidenceDigest;
  if(evidence.evidenceDigest!==sha256(JSON.stringify(core)))throw new Error(`VX_PP5_EVIDENCE_TAMPERED: ${name} digest mismatch.`);
}
if(artifact.sourceRevision!==browser.sourceRevision||artifact.workflowRunId!==browser.workflowRunId||artifact.workflowRunAttempt!==browser.workflowRunAttempt||artifact.sourceRepository!==browser.sourceRepository)
  throw new Error('VX_PP5_EVIDENCE_SPLIT_RUN: artifact and browser evidence were produced by different release contexts.');

const profiles=['pure-vx','react','vue','svelte'];
if(JSON.stringify(artifact.projects.map((entry)=>entry.profile))!==JSON.stringify(profiles))
  throw new Error('VX_PP5_PROJECT_MATRIX_INVALID: artifact project profile matrix differs.');
for(const project of artifact.projects){
  if(project.buildPassed!==true||project.preview?.status!==200)throw new Error(`VX_PP5_PROJECT_NOT_PROVEN: '${project.profile}' build/preview is incomplete.`);
  if(!/^[a-f0-9]{64}$/u.test(project.lockfileSha256??''))throw new Error(`VX_PP5_LOCK_DIGEST_INVALID: '${project.profile}'.`);
  for(const spec of Object.values(project.installedDirectVX??{})){
    if(!String(spec).startsWith('file:'))throw new Error(`VX_PP5_NON_ARTIFACT_DEPENDENCY: '${project.profile}' contains a non-file VX dependency.`);
  }
}
if(!Array.isArray(artifact.packages)||artifact.packages.length<10)throw new Error('VX_PP5_PACKAGE_MATRIX_INVALID: too few public VX tarballs were recorded.');
for(const pkg of artifact.packages){
  if(!pkg.name?.startsWith('@vx-foundation/')||!/^[a-f0-9]{64}$/u.test(pkg.sha256??'')||!/^[a-f0-9]{128}$/u.test(pkg.sha512??''))
    throw new Error(`VX_PP5_PACKAGE_DIGEST_INVALID: '${pkg.name}'.`);
}

const expected=new Set(['chromium','firefox','webkit'].flatMap((engine)=>profiles.map((profile)=>`${engine}:${profile}`)));
const seen=new Set();
for(const cell of browser.cells??[]){
  const key=`${cell.engine}:${cell.profile}`;
  if(!expected.has(key)||seen.has(key)||cell.status!=='passed')throw new Error(`VX_PP5_BROWSER_CELL_INVALID: '${key}'.`);
  seen.add(key);
}
if(seen.size!==12||browser.expectedCells!==12||browser.provenCells!==12)throw new Error(`VX_PP5_BROWSER_EVIDENCE_INCOMPLETE: ${seen.size}/12 cells proved.`);

console.log(`VX PP-5 production artifact evidence verified: ${artifact.packages.length} tarballs, 4 npm-installed projects, 12/12 browser cells.`);
