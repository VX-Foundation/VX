import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs'; import { resolve } from 'node:path'; import { spawnSync } from 'node:child_process'; import test from 'node:test';
const root=resolve(import.meta.dirname,'..','..'); const read=(p)=>readFileSync(resolve(root,p),'utf8');
test('P18 permanently gates concrete framework coupling out of the execution core',()=>{const r=spawnSync(process.execPath,['scripts/verify-official-optional-libraries-phase18.mjs'],{cwd:root,encoding:'utf8'});assert.equal(r.status,0,`${r.stdout}\n${r.stderr}`);});
test('P18 preserves neutral adapter infrastructure',()=>{assert.match(read('packages/core/src/external-framework-adapter.ts'),/ExternalFrameworkAdapter/);assert.match(read('packages/bundler/src/interop.ts'),/activeAdapterId|adapterId/);});


test('P18 external execution is gated by the authoritative adapter control-plane', () => {
  const interop = read('packages/bundler/src/interop.ts');
  for (const token of ['loadAuthoritativeExternalFrameworkHost','validateExternalFrameworkAdapter','VX_EXTERNAL_ADAPTER_IDENTITY_MISMATCH','VX_EXTERNAL_ADAPTER_EXTENSION_MISMATCH','VX_EXTERNAL_ADAPTER_OWNERSHIP_VIOLATION']) assert.ok(interop.includes(token), token);
  const loader = interop.indexOf('host = await loadAuthoritativeExternalFrameworkHost');
  const delegated = interop.indexOf("const entrypoint = `${host.adapter.id}/vite`");
  assert.ok(loader >= 0 && delegated > loader);
});

test('P18 SSR adapters cannot resolve arbitrary module identifiers', () => {
  const abi = read('packages/interop/src/adapter.ts');
  assert.match(abi, /readonly module: Readonly<Record<string, unknown>>/);
  assert.match(abi, /Adapters MUST NOT resolve or import this value/);
  for (const framework of ['react', 'vue', 'svelte']) {
    const runtime = read(`packages/${framework}/src/ssr-runtime.ts`);
    assert.ok(!runtime.includes('import(moduleId)'), `${framework} must not dynamically import moduleId`);
    assert.ok(runtime.includes('host has already resolved and authorized'), `${framework} must document host authority`);
    assert.ok(runtime.includes('module[exportName]'), `${framework} must render only from the authorized namespace`);
  }
});
