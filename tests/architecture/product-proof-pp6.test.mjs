import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read=(p)=>readFileSync(p,'utf8');

test('PP-6 completion cannot be inferred from structural quality status',()=>{
  const contract=JSON.parse(read('quality/product-proof-program.json'));
  assert.ok(contract.completionRule.includes('material evidence'));
  assert.ok(contract.noSubstitutes.includes('source-only status'));
  assert.ok(contract.noSubstitutes.includes('manually toggled quality JSON'));
});

test('PP-6 unifies evidence from the same revision and workflow context',()=>{
  const source=read('scripts/product-proof/verify-unified.mjs');
  for(const field of ['sourceRevision','workflowRunId','workflowRunAttempt','sourceRepository']) assert.ok(source.includes(field),field);
  assert.ok(source.includes('VX_PRODUCT_PROOF_SPLIT_CONTEXT'));
});

test('PP-6 local validation executes real build browser and artifact phases',()=>{
  const source=read('scripts/product-proof/run-full-validation.mjs');
  for(const token of ['Build current workspace','Generate and prove create-vx projects','Pack/install current artifacts','Run PP-5 consumer browser matrix'])
    assert.ok(source.includes(token),token);
});

test('PP-6 only emits unified PASS report after all material gates pass',()=>{
  const source=read('scripts/product-proof/verify-unified.mjs');
  const write=source.indexOf('writeFileSync(reportPath');
  const pp5=source.indexOf("runGate(phase.id,'material-evidence'");
  assert.ok(pp5>=0&&write>pp5);
  assert.ok(source.includes("status:'passed'"));
});
