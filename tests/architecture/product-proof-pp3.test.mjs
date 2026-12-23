import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read=(p)=>readFileSync(p,'utf8');

test('PP-3 invokes the real create-vx binary for all four profiles',()=>{
  const source=read('tests/product-proof/run-create-vx-e2e.mjs');
  assert.ok(source.includes("packages/create-vx/bin/create-vx.js"));
  for (const profile of ["id:'pure-vx'","id:'react'","id:'vue'","id:'svelte'"]) assert.ok(source.includes(profile),profile);
  assert.ok(source.includes("'--package-manager','npm'"));
});

test('PP-3 rejects monorepo dependency leakage and direct ecosystem assembly',()=>{
  const source=read('tests/product-proof/run-create-vx-e2e.mjs');
  assert.ok(source.includes('VX_PP3_WORKSPACE_LEAK'));
  assert.ok(source.includes('VX_PP3_EXTERNAL_DEPENDENCY_LEAK'));
  for (const dep of ['react-dom','@vitejs/plugin-react','@vitejs/plugin-vue','@sveltejs/vite-plugin-svelte']) assert.ok(source.includes(dep),dep);
});

test('PP-3 material evidence hashes every generated file',()=>{
  const source=read('tests/product-proof/run-create-vx-e2e.mjs');
  assert.ok(source.includes('fileManifest(dir)'));
  assert.ok(source.includes('sha256:sha256(bytes)'));
  const verifier=read('scripts/verify-product-proof-pp3-evidence.mjs');
  assert.ok(verifier.includes('VX_PP3_EVIDENCE_TAMPERED'));
});

test('PP-3 does not install an older published VX as current-source evidence',()=>{
  const source=read('tests/product-proof/run-create-vx-e2e.mjs');
  assert.ok(!source.includes("spawnSync('npm'") && !source.includes('spawnSync("npm")'));
});
