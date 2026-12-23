import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
const read=(p)=>readFileSync(p,'utf8');
const readiness=JSON.parse(read('release/v1-readiness.json'));
const expected=new Map([
  ['pwa-native-installation-device-lab','node scripts/release/evidence/verify-pwa-device-lab.mjs'],
  ['external-audit','node scripts/release/evidence/verify-external-audit.mjs'],
  ['reproducible-native-benchmarks','node scripts/release/evidence/verify-public-benchmarks.mjs'],
  ['official-applications-in-production','node scripts/release/evidence/verify-production-applications.mjs'],
  ['canary-next-stabilization-period','node scripts/release/evidence/verify-stabilization.mjs']
]);
for (const [id,gate] of expected) {
  const criterion=readiness.criteria.find((entry)=>entry.id===id);
  assert.ok(criterion,`missing criterion ${id}`);
  assert.equal(criterion.status,'evidence-gated',`${id} must not depend on a manually toggled completion status`);
  assert.equal(criterion.gate,gate,`${id} gate mismatch`);
  assert.ok(existsSync(gate.replace(/^node /u,'')),`${id} verifier is missing`);
}
const verifier=read('scripts/release/verify-v1-readiness.mjs');
for (const token of [
  'verify-pwa-device-lab.mjs','verify-external-audit.mjs','verify-public-benchmarks.mjs',
  'verify-production-applications.mjs','verify-stabilization.mjs'
]) assert.ok(verifier.includes(token),token);
const workflow=read('.github/workflows/release.yml');
for (const token of ['Run native public benchmark suite','Capture reproducible benchmark evidence','stable-public-benchmarks'])
  assert.ok(workflow.includes(token),token);
assert.ok(!readiness.criteria.some((entry)=>expected.has(entry.id)&&entry.status==='complete'),'external evidence must never be pre-declared complete');
console.log('VX P1-G.3 stable readiness evidence contract verified: five real-world gates are material, fail-closed and not manually completable.');
