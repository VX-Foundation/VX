import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const path=resolve('artifacts/product-proof/pp3-create-vx-evidence.json');
if (!existsSync(path)) throw new Error('VX_PP3_EVIDENCE_MISSING: create-vx product proof artifact is missing.');
const evidence=JSON.parse(readFileSync(path,'utf8'));
assert.equal(evidence.schema,'vx.create-vx-product-proof','VX_PP3_EVIDENCE_INVALID');
assert.equal(evidence.version,1,'VX_PP3_EVIDENCE_INVALID');
assert.equal(evidence.status,'passed','VX_PP3_EVIDENCE_NOT_PASSED');
assert.deepEqual(evidence.profiles.map((p)=>p.profile),['pure-vx','react','vue','svelte'],'VX_PP3_PROFILE_MATRIX_INVALID');
for (const profile of evidence.profiles) {
  assert.ok(Array.isArray(profile.files)&&profile.files.length>=5,`VX_PP3_FILES_INVALID: ${profile.profile}`);
  for (const file of profile.files) assert.match(file.sha256,/^[a-f0-9]{64}$/u,`VX_PP3_FILE_DIGEST_INVALID: ${profile.profile}#${file.path}`);
}
if (process.env.GITHUB_SHA) assert.equal(evidence.sourceRevision,process.env.GITHUB_SHA,'VX_PP3_EVIDENCE_STALE');
if (process.env.GITHUB_RUN_ID) assert.equal(evidence.workflowRunId,process.env.GITHUB_RUN_ID,'VX_PP3_EVIDENCE_REUSED');
if (process.env.GITHUB_RUN_ATTEMPT) assert.equal(evidence.workflowRunAttempt,process.env.GITHUB_RUN_ATTEMPT,'VX_PP3_EVIDENCE_REUSED');
if (process.env.GITHUB_REPOSITORY) assert.equal(evidence.sourceRepository,process.env.GITHUB_REPOSITORY,'VX_PP3_EVIDENCE_FOREIGN');
const core={...evidence};delete core.evidenceDigest;
const actual=createHash('sha256').update(JSON.stringify(core)).digest('hex');
assert.equal(evidence.evidenceDigest,actual,'VX_PP3_EVIDENCE_TAMPERED');
console.log('VX PP-3 create-vx material evidence verified.');
