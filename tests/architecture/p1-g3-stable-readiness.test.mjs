import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read=(p)=>readFileSync(p,'utf8');

test('P1-G.3 stable external criteria are evidence-gated, not manually completed',()=>{
  const readiness=JSON.parse(read('release/v1-readiness.json'));
  const ids=['pwa-native-installation-device-lab','external-audit','reproducible-native-benchmarks','official-applications-in-production','canary-next-stabilization-period'];
  for (const id of ids) assert.equal(readiness.criteria.find((entry)=>entry.id===id)?.status,'evidence-gated',id);
});

test('P1-G.3 external audit verifies the material report digest and open severity',()=>{
  const source=read('scripts/release/evidence/verify-external-audit.mjs');
  for (const token of ['VX_EXTERNAL_AUDIT_REPORT_TAMPERED', "['critical','high']", 'independent']) assert.ok(source.includes(token),token);
});

test('P1-G.3 production evidence requires HTTPS, multiple observations and calendar duration',()=>{
  const source=read('scripts/release/evidence/verify-production-applications.mjs');
  for (const token of ["^https:\\/\\/", 'minimumCalendarDays', 'observations.length < 3']) assert.ok(source.includes(token),token);
});

test('P1-G.3 stabilization entries are content-integrity checked',()=>{
  const source=read('scripts/release/evidence/verify-stabilization.mjs');
  assert.ok(source.includes('VX_STABILIZATION_TAMPERED'));
  assert.ok(source.includes('releaseArtifactDigest'));
});

test('P1-G.3 Stable CI captures the full public native benchmark suite',()=>{
  const workflow=read('.github/workflows/release.yml');
  assert.ok(workflow.includes('pnpm bench:public'));
  assert.ok(workflow.includes('capture-public-benchmarks.mjs'));
  assert.ok(workflow.includes('stable-public-benchmarks'));
});
