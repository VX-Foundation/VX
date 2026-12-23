import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read=(p)=>readFileSync(p,'utf8');
const contract=JSON.parse(read('quality/product-proof-program.json'));
const pkg=JSON.parse(read('package.json'));
const full=read('scripts/product-proof/run-full-validation.mjs');
const unified=read('scripts/product-proof/verify-unified.mjs');
const workflow=read('.github/workflows/ci.yml');

assert.deepEqual(contract.phases.map((entry)=>entry.id),['PP-3','PP-5']);
assert.ok(contract.completionRule.includes('material evidence'));
for(const token of ['PP-3','PP-5','product-proof:pp6:evidence']) assert.ok(`${full}\n${unified}`.includes(token),token);
for(const command of ['product-proof:status','product-proof:pp6:evidence','product-proof:report','validate:framework'])
  assert.equal(typeof pkg.scripts?.[command],'string',command);
for(const token of ['VX_PRODUCT_PROOF_SPLIT_CONTEXT','VX_PRODUCT_PROOF_UNBOUND','VX_PRODUCT_PROOF_STALE','12'])
  assert.ok(unified.includes(token),token);
assert.ok(full.includes("playwright','install','chromium','firefox','webkit"),'full local validation must install all three browser engines');
assert.ok(workflow.includes('Unified VX Product Proof'),'CI must have a final PP-6 aggregation job');
assert.ok(workflow.includes('framework-validation.json'),'CI must upload PP-6 material evidence');
console.log('VX PP-6 contract verified: one fail-closed local/CI framework validation authority covers PP-3 and PP-5.');
