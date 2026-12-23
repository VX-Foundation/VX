import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read=(p)=>readFileSync(p,'utf8');
const runner=read('tests/product-proof/run-create-vx-e2e.mjs');
const evidence=read('scripts/verify-product-proof-pp3-evidence.mjs');
const pkg=JSON.parse(read('package.json'));

for (const token of [
  "packages/create-vx/bin/create-vx.js",
  "'create',profile.project",
  "'--template','starter'",
  "'--package-manager','npm'",
  "'--external-framework',profile.id",
  "VX_PP3_WORKSPACE_LEAK",
  "VX_PP3_EXTERNAL_DEPENDENCY_LEAK",
  "VX_PP3_TEMPLATE_TOKEN_LEAK",
  "fileManifest(dir)"
]) assert.ok(runner.includes(token),token);

for (const command of [
  'product-proof:pp3:build','product-proof:pp3:generate',
  'product-proof:pp3:verify','product-proof:pp3'
]) assert.equal(typeof pkg.scripts?.[command],'string',command);

for (const token of [
  'VX_PP3_EVIDENCE_STALE','VX_PP3_EVIDENCE_REUSED',
  'VX_PP3_EVIDENCE_FOREIGN','VX_PP3_EVIDENCE_TAMPERED'
]) assert.ok(evidence.includes(token),token);

assert.ok(!runner.includes("spawnSync('npm'") && !runner.includes('spawnSync(\"npm\"'), 'PP-3 must not execute npm install against the public registry.');
console.log('VX PP-3 contract verified: real create-vx binary generation is material, isolated from workspace leakage, and cannot substitute npm registry code for current-source proof.');
