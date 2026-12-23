import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import test from 'node:test';

const root = resolve(import.meta.dirname, '..', '..');
const source = (path) => readFileSync(resolve(root, path), 'utf8');
const json = (path) => JSON.parse(source(path));
const concretePattern = /\b(?:react|vue|svelte)\b/i;

function interopFiles() {
  return [
    'packages/interop/src/adapter.ts',
    'packages/interop/src/browser.ts',
    'packages/interop/src/contracts.ts',
    'packages/interop/src/external-framework-state.ts',
    'packages/interop/src/external.ts',
    'packages/interop/src/framework.ts',
    'packages/interop/src/index.ts',
    'packages/interop/src/node.ts',
    'packages/interop/src/optional-library-registry.ts',
    'packages/interop/src/resolver.ts',
    'packages/interop/src/runtime.ts',
    'packages/interop/src/types.ts',
    'packages/interop/test/interop.test.ts',
    'packages/interop/README.md',
    'packages/interop/package.json'
  ];
}

test('P7 packages/interop contains no concrete external framework identity', () => {
  for (const path of interopFiles()) {
    assert.doesNotMatch(source(path), concretePattern, `${path} must remain concrete-framework neutral`);
  }
});

test('P7 removes closed framework unions and source-extension autodetection from interop', () => {
  const framework = source('packages/interop/src/framework.ts');
  const external = source('packages/interop/src/external.ts');
  assert.match(framework, /readonly framework: string/);
  assert.doesNotMatch(framework, /'[^']+'\s*\|\s*'[^']+'/);
  assert.doesNotMatch(external, /FRAMEWORK_BY_EXTENSION|detectExternalFramework|\.tsx|\.jsx|\.vue|\.svelte/);
  assert.match(external, /normalizeExternalIslandStrategy/);
  assert.match(external, /assertExternalSerializable/);
});

test('P7 shared descriptor identity is opaque instead of a concrete union', () => {
  const types = source('packages/types/src/component-ir.ts');
  const index = source('packages/types/src/index.ts');
  assert.match(types, /export type ExternalFrameworkId = string/);
  assert.match(types, /framework: ExternalFrameworkId/);
  assert.match(index, /ExternalFrameworkId/);
  assert.doesNotMatch(types, concretePattern);
});

test('P7 runtime and DevTools transport validate external identity generically', () => {
  const runtime = source('packages/runtime/src/external-islands.ts');
  const devtools = source('packages/devtools/src/protocol.ts');
  assert.match(runtime, /framework: string/);
  assert.match(runtime, /validExternalAdapterIdentity/);
  assert.doesNotMatch(runtime, concretePattern);
  assert.match(devtools, /framework: string/);
  assert.doesNotMatch(devtools, concretePattern);
});

test('P7 keeps later compiler/bundler boundaries monotonic', () => {
  const compiler = source('packages/compiler/src/components/resolver.ts');
  const bundler = source('packages/bundler/src/interop.ts');
  const delivery = json('quality/official-optional-libraries/phase-delivery-contract.json');
  if (delivery.phases?.some((entry) => entry.id === 'P8')) assert.doesNotMatch(compiler, /\b(?:react|vue|svelte)\b|\.tsx|\.jsx|\.vue|\.svelte/i);
  else for (const token of ["return 'react'", "return 'vue'", "return 'svelte'"]) assert.ok(compiler.includes(token), `P8 boundary missing ${token}`);
  const phase9Delivered = delivery.phases?.some((entry) => entry.id === 'P9');
  for (const token of ['usage.react', 'usage.vue', 'usage.svelte']) {
    if (phase9Delivered) assert.ok(!bundler.includes(token), `P9 cleanup incomplete: ${token}`);
    else assert.ok(bundler.includes(token), `P9 boundary missing ${token}`);
  }
});

test('P7 concrete runtime/compiler ownership remains in the three optional packages', () => {
  for (const name of ['react', 'vue', 'svelte']) {
    const manifest = json(`packages/${name}/package.json`);
    assert.equal(manifest.name, `@vx-foundation/${name}`);
    assert.equal(manifest.vx?.optionalLibrary?.kind, 'external-framework');
    assert.equal(manifest.vx?.optionalLibrary?.adapter?.abiVersion, 1);
  }
});

test('P7 neutral external boundary remains executable without a concrete adapter package', () => {
  const script = `
    import { assertExternalSerializable, cloneExternalSerializable, normalizeExternalIslandStrategy } from './packages/interop/src/external.ts';
    const input = { nested: { value: 1 } };
    assertExternalSerializable(input);
    const cloned = cloneExternalSerializable(input);
    if (cloned === input || cloned.nested === input.nested) throw new Error('clone boundary did not isolate records');
    if (normalizeExternalIslandStrategy(undefined) !== 'visible') throw new Error('default strategy drifted');
    let failed = false;
    try { normalizeExternalIslandStrategy('eager'); } catch { failed = true; }
    if (!failed) throw new Error('invalid strategy must fail closed');
  `;
  const result = spawnSync(process.execPath, ['--experimental-strip-types', '--input-type=module', '--eval', script], { cwd: root, encoding: 'utf8' });
  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
});
