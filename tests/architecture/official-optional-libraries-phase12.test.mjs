import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import test from 'node:test';

const root = resolve(import.meta.dirname, '..', '..');
const source = (path) => readFileSync(resolve(root, path), 'utf8');
const json = (path) => JSON.parse(source(path));
const concreteCompilerPattern = /\b(?:react|vue|svelte)\b|\.tsx|\.jsx|\.vue|\.svelte/i;

async function loadContract() {
  const compiledRoot = mkdtempSync(join(tmpdir(), 'vx-p12-contract-'));
  const shim = join(compiledRoot, 'node-shims.d.ts');
  writeFileSync(shim, "declare module 'node:path' { export const extname: (value: string) => string; }\n");
  const result = spawnSync(process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm', [
    'exec', 'tsc',
    '--pretty', 'false', '--target', 'ES2022', '--module', 'NodeNext', '--moduleResolution', 'NodeNext',
    '--strict', '--skipLibCheck', '--declaration', 'false', '--sourceMap', 'false', '--outDir', join(compiledRoot, 'out'),
    resolve(root, 'packages/compiler/src/components/external-source-contract.ts'), shim
  ], { cwd: root, encoding: 'utf8', shell: process.platform === 'win32' });
  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
  const contract = await import(`${pathToFileURL(join(compiledRoot, 'out/external-source-contract.js')).href}?${Date.now()}`);
  return { contract, cleanup: () => rmSync(compiledRoot, { recursive: true, force: true }) };
}

const hints = Object.freeze([
  Object.freeze({ adapterId: '@vx-foundation/react', label: 'React', extensions: Object.freeze(['.tsx', '.jsx']), installCommand: 'npm install @vx-foundation/react' }),
  Object.freeze({ adapterId: '@vx-foundation/vue', label: 'Vue', extensions: Object.freeze(['.vue']), installCommand: 'npm install @vx-foundation/vue' }),
  Object.freeze({ adapterId: '@vx-foundation/svelte', label: 'Svelte', extensions: Object.freeze(['.svelte']), installCommand: 'npm install @vx-foundation/svelte' })
]);

test('P12 compiler remains neutral and consumes only host-injected diagnostic hints', () => {
  for (const path of [
    'packages/compiler/src/components/external-source-contract.ts',
    'packages/compiler/src/components/external-source-ownership.ts',
    'packages/compiler/src/components/resolver.ts'
  ]) assert.doesNotMatch(source(path), concreteCompilerPattern, `${path} regained concrete framework knowledge`);
  assert.match(source('packages/compiler/src/components/resolver.ts'), /externalFrameworkDiagnosticHints/);
  assert.match(source('packages/compiler/src/components/external-source-contract.ts'), /Product-level diagnostic metadata/);
});

test('P12 Pure VX diagnostic reports file, required integration, active state and correction', async () => {
  const { contract, cleanup } = await loadContract();
  try {
    const diagnostic = contract.externalFrameworkImportDiagnostic('/project/src/Counter.tsx', undefined, hints);
    assert.equal(diagnostic.code, 'VX_EXTERNAL_FRAMEWORK_NOT_ENABLED');
    assert.match(diagnostic.message, /@vx-foundation\/react/);
    assert.match(diagnostic.message, /Pure VX/);
    assert.match(diagnostic.suggestion, /npm install @vx-foundation\/react/);
    assert.deepEqual(diagnostic.notes, [
      'Source file: /project/src/Counter.tsx',
      'Required integration: @vx-foundation/react',
      'Active integration: None (Pure VX)',
      'Owned extension: .tsx'
    ]);
  } finally { cleanup(); }
});

test('P12 cross-integration import reports the required and active integrations without suggesting mixed installation', async () => {
  const { contract, cleanup } = await loadContract();
  try {
    const active = Object.freeze({ adapterId: '@vx-foundation/react', packageName: '@vx-foundation/react', packageVersion: '0.2.0', extensions: Object.freeze(['.tsx', '.jsx']) });
    const diagnostic = contract.externalFrameworkImportDiagnostic('/project/src/Card.vue', active, hints);
    assert.equal(diagnostic.code, 'VX_EXTERNAL_SOURCE_OWNED_BY_OTHER_ADAPTER');
    assert.match(diagnostic.message, /@vx-foundation\/vue/);
    assert.match(diagnostic.message, /@vx-foundation\/react/);
    assert.match(diagnostic.suggestion, /remove '@vx-foundation\/react' and enable only '@vx-foundation\/vue'/);
    assert.doesNotMatch(diagnostic.suggestion, /npm install @vx-foundation\/vue/);
    assert.match(diagnostic.suggestion, /Do not install both integrations together/);
    assert.ok(diagnostic.notes.includes('Required integration: @vx-foundation/vue'));
    assert.ok(diagnostic.notes.includes('Active integration: @vx-foundation/react'));
  } finally { cleanup(); }
});

test('P12 ambiguous host hints fail closed and unknown sources keep a generic safe diagnostic', async () => {
  const { contract, cleanup } = await loadContract();
  try {
    assert.throws(() => contract.externalFrameworkImportDiagnostic('/project/Card.ext', undefined, [
      { adapterId: '@example/a', label: 'A', extensions: ['.ext'] },
      { adapterId: '@example/b', label: 'B', extensions: ['.ext'] }
    ]), /VX_EXTERNAL_DIAGNOSTIC_HINTS_INVALID/);
    const unknown = contract.externalFrameworkImportDiagnostic('/project/Card.unknown', undefined, hints);
    assert.equal(unknown.code, 'VX_EXTERNAL_FRAMEWORK_NOT_ENABLED');
    assert.ok(unknown.notes.includes('Required integration: Unknown'));
  } finally { cleanup(); }
});

test('P12 official CLI catalog is the only concrete product hint source and matches optional-library metadata', () => {
  const cli = source('packages/core/src/cli/scaffold/external-framework.ts');
  assert.match(cli, /officialExternalFrameworkDiagnosticHints/);
  const expected = new Map([
    ['react', ['.tsx', '.jsx']],
    ['vue', ['.vue']],
    ['svelte', ['.svelte']]
  ]);
  for (const [name, extensions] of expected) {
    const manifest = json(`packages/${name}/package.json`);
    assert.deepEqual(manifest.vx.optionalLibrary.adapter.extensions, extensions);
    for (const extension of extensions) assert.ok(cli.includes(`'${extension}'`), `CLI hint catalog missing ${extension}`);
  }
});

test('P12 official dev/build path propagates diagnostic hints without changing adapter selection', () => {
  const cli = source('packages/core/src/cli/cli.ts');
  const core = source('packages/core/src/index.ts');
  const dev = source('packages/bundler/src/dev-server.ts');
  const bundler = source('packages/bundler/src/plugin.ts');
  const build = source('packages/bundler/src/build.ts');
  for (const text of [cli, core, dev, bundler, build]) assert.match(text, /externalFrameworkDiagnosticHints/);
  assert.match(bundler, /diagnostic\.suggestion/);
  assert.match(bundler, /diagnostic\.notes/);
  assert.match(bundler, /Correction:/);
  assert.match(cli, /officialExternalFrameworkDiagnosticHints\(/);
  assert.match(source('packages/compiler/src/components/external-source-ownership.ts'), /discoverExternalFrameworkApplicationState/);
  assert.doesNotMatch(source('packages/compiler/src/components/external-source-contract.ts'), /discoverExternalFrameworkApplicationState|register|enableAdapter/);
});

test('P12 preserves the Phase 13 boundary monotonically', () => {
  const delivery = json('quality/official-optional-libraries/phase-delivery-contract.json');
  const evidence = json('quality/official-optional-libraries/phase12-import-diagnostics-contract.json');
  assert.equal(evidence.rules.phase13SSRHydrationNotImplemented, true, 'P12 historical evidence must remain frozen');
  const p13 = delivery.phases?.find((entry) => entry.id === 'P13');
  if (!p13) return;
  assert.ok(p13.implementation?.includes('packages/runtime/src/external-islands.ts'));
  assert.ok(p13.implementation?.includes('packages/runtime/src/server-platform/render.ts'));
  assert.ok(p13.releaseGate?.includes('verify:optional-libraries:phase13'));
});
