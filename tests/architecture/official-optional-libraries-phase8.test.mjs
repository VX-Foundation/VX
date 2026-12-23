import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import test from 'node:test';

const root = resolve(import.meta.dirname, '..', '..');
const source = (path) => readFileSync(resolve(root, path), 'utf8');
const json = (path) => JSON.parse(source(path));
const concreteCompilerPattern = /\b(?:react|vue|svelte)\b|\.tsx|\.jsx|\.vue|\.svelte/i;

function sourceFiles(dir) {
  const out = [];
  for (const name of readdirSync(resolve(root, dir))) {
    const relative = join(dir, name);
    const stats = statSync(resolve(root, relative));
    if (stats.isDirectory()) out.push(...sourceFiles(relative));
    else if (name.endsWith('.ts')) out.push(relative);
  }
  return out;
}

test('P8 compiler source contains no concrete external framework identity or extension catalog', () => {
  for (const path of sourceFiles('packages/compiler/src')) {
    assert.doesNotMatch(source(path), concreteCompilerPattern, `${path} contains forbidden concrete framework knowledge`);
  }
});

test('P8 resolver routes source ownership through Official Optional Library metadata', () => {
  const resolver = source('packages/compiler/src/components/resolver.ts');
  const ownership = source('packages/compiler/src/components/external-source-ownership.ts');
  const registry = source('packages/interop/src/optional-library-registry.ts');
  assert.match(resolver, /discoverExternalFrameworkSourceOwnership/);
  assert.match(resolver, /externalSourceOwnedBy/);
  assert.match(ownership, /discoverExternalFrameworkApplicationState/);
  assert.match(ownership, /metadata\.adapter\?\.extensions/);
  assert.match(registry, /readonly extensions\?: readonly string\[\]/);
  assert.doesNotMatch(ownership, /import\s*\(/, 'source ownership discovery must not execute adapter modules');
});

test('P8 official framework packages publish explicit adapter source ownership metadata', () => {
  const expected = new Map([
    ['react', ['.tsx', '.jsx']],
    ['vue', ['.vue']],
    ['svelte', ['.svelte']]
  ]);
  for (const [name, extensions] of expected) {
    const manifest = json(`packages/${name}/package.json`);
    assert.deepEqual(manifest.vx.optionalLibrary.adapter.extensions, extensions);
    assert.equal(manifest.vx.optionalLibrary.adapter.abiVersion, 1);
    assert.equal(manifest.vx.optionalLibrary.kind, 'external-framework');
  }
});

test('P8 generic source ownership contract accepts only declared extensions and fails closed otherwise', async () => {
  const compiledRoot = mkdtempSync(join(tmpdir(), 'vx-p8-contract-'));
  try {
    const shim = join(compiledRoot, 'node-shims.d.ts');
    writeFileSync(shim, "declare module 'node:path' { export const extname: (value: string) => string; }\n");
    const result = spawnSync(process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm', [
      'exec', 'tsc',
      '--pretty', 'false', '--target', 'ES2022', '--module', 'NodeNext', '--moduleResolution', 'NodeNext',
      '--strict', '--skipLibCheck', '--declaration', 'false', '--sourceMap', 'false', '--outDir', join(compiledRoot, 'out'),
      resolve(root, 'packages/compiler/src/components/external-source-contract.ts'), shim
    ], { cwd: root, encoding: 'utf8', shell: process.platform === 'win32' });
    assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
    const contract = await import(pathToFileURL(join(compiledRoot, 'out/external-source-contract.js')).href);
    const owner = Object.freeze({ adapterId: '@example/adapter', packageName: '@example/adapter', packageVersion: '1.0.0', extensions: Object.freeze(['.ext']) });
    assert.equal(contract.externalSourceOwnedBy('/project/Card.ext', owner), true);
    assert.equal(contract.externalSourceOwnedBy('/project/Card.other', owner), false);
    const pure = contract.externalFrameworkNotEnabledDiagnostic('/project/Card.ext', undefined);
    assert.equal(pure.code, 'VX_EXTERNAL_FRAMEWORK_NOT_ENABLED');
    assert.match(pure.message, /no enabled external framework adapter/);
    const mismatch = contract.externalFrameworkNotEnabledDiagnostic('/project/Card.other', owner);
    assert.equal(mismatch.code, 'VX_EXTERNAL_FRAMEWORK_NOT_ENABLED');
    assert.match(mismatch.message, /@example\/adapter/);
  } finally {
    rmSync(compiledRoot, { recursive: true, force: true });
  }
});

test('P8 registry validates adapter extension metadata and forbids claiming VX source ownership', () => {
  const registry = source('packages/interop/src/optional-library-registry.ts');
  assert.match(registry, /VX_OPTIONAL_LIBRARY_ADAPTER_EXTENSIONS_INVALID/);
  assert.match(registry, /extensions\.includes\('\.vx'\)/);
  assert.match(registry, /validAdapterExtension/);
});

test('P8 virtual TypeScript analysis uses the resolved external import set instead of extension inference', () => {
  const virtual = source('packages/compiler/src/typecheck/virtual-ts.ts');
  const core = source('packages/compiler/src/core.ts');
  assert.match(virtual, /importedContracts\?\.get\(statement\.source\)\?\.kind === 'interop'/);
  assert.doesNotMatch(virtual, concreteCompilerPattern);
  assert.match(core, /importedContracts\.set\(imported\.source, externalTypecheckContract/);
});

test('P8 preserves the Phase 9 bundler boundary', () => {
  const bundler = source('packages/bundler/src/interop.ts');
  const delivery = json('quality/official-optional-libraries/phase-delivery-contract.json');
  const phase9Delivered = delivery.phases?.some((entry) => entry.id === 'P9');
  for (const token of ['usage.react', 'usage.vue', 'usage.svelte']) {
    if (phase9Delivered) assert.ok(!bundler.includes(token), `P9 cleanup incomplete: ${token}`);
    else assert.ok(bundler.includes(token), `P9 boundary missing ${token}`);
  }
});
