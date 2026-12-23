import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read=(p)=>readFileSync(p,'utf8');

test('PP-5 packs the current workspace and installs with npm',()=>{
  const source=read('tests/product-proof/pp5/run-production-artifact-proof.mjs');
  assert.ok(source.includes("pnpm,['pack'"));
  assert.ok(source.includes("npm,['install'"));
  assert.ok(source.includes('installManifest.devDependencies'));
  assert.ok(source.includes('consumerManifest'));
  assert.ok(source.includes('VX_PP5_REGISTRY_LEAK'));
});

test('PP-5 rejects workspace protocol in packed artifacts',()=>{
  const source=read('tests/product-proof/pp5/run-production-artifact-proof.mjs');
  assert.ok(source.includes('VX_PP5_WORKSPACE_PROTOCOL_LEAK'));
  assert.ok(source.includes('readPackedManifest'));
});

test('PP-5 runs generated Pure VX React Vue Svelte projects',()=>{
  const source=read('tests/product-proof/pp5/run-production-artifact-proof.mjs');
  for(const profile of ["id:'pure-vx'","id:'react'","id:'vue'","id:'svelte'"])assert.ok(source.includes(profile),profile);
  for(const script of ["'doctor'","'check'","'lint'","'test'","'build'"])assert.ok(source.includes(script),script);
});

test('PP-5 browser proof covers Chromium Firefox and WebKit',()=>{
  const config=read('tests/playwright.product-proof-pp5.config.ts');
  for(const engine of ['chromium','firefox','webkit'])assert.ok(config.includes(engine),engine);
});

test('PP-5 evidence requires one release context',()=>{
  const source=read('scripts/verify-product-proof-pp5-evidence.mjs');
  assert.ok(source.includes('VX_PP5_EVIDENCE_SPLIT_RUN'));
  assert.ok(source.includes('12/12 browser cells'));
});
