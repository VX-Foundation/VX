import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import test from 'node:test';

const root = resolve(import.meta.dirname, '..', '..');
const manifest = JSON.parse(readFileSync(resolve(root, 'packages/svelte/package.json'), 'utf8'));
const source = (path) => readFileSync(resolve(root, path), 'utf8');

test('P6 publishes Svelte as an explicit external-framework Official Optional Library', () => {
  assert.equal(manifest.name, '@vx-foundation/svelte');
  assert.equal(manifest.vx?.optionalLibrary?.kind, 'external-framework');
  assert.equal(manifest.vx?.optionalLibrary?.adapter?.abiVersion, 1);
  assert.equal(manifest.vx?.optionalLibrary?.adapter?.entrypoint, './adapter');
  for (const entry of ['./adapter', './client', './server', './vite', './testing']) assert.ok(manifest.exports?.[entry]);
});

test('P6 one-install package owns Svelte runtime, compiler and native Vite tooling', () => {
  assert.equal(manifest.dependencies?.svelte, '5.56.8');
  assert.equal(manifest.dependencies?.['@sveltejs/vite-plugin-svelte'], '5.0.3');
  assert.equal(manifest.dependencies?.typescript, 'catalog:');
  for (const packagePath of [
    'packages/core/package.json', 'packages/compiler/package.json', 'packages/bundler/package.json',
    'packages/runtime/package.json', 'packages/interop/package.json'
  ]) {
    const candidate = JSON.parse(source(packagePath));
    const dependencies = { ...candidate.dependencies, ...candidate.optionalDependencies, ...candidate.peerDependencies };
    for (const forbidden of ['svelte', '@sveltejs/vite-plugin-svelte']) {
      assert.equal(Object.prototype.hasOwnProperty.call(dependencies, forbidden), false, `${packagePath} owns ${forbidden}`);
    }
  }
});

test('P6 retires the Svelte bridge from interop/runtime and routes generated islands through the optional package', () => {
  assert.equal(source('packages/interop/package.json').includes('"./svelte"'), false);
  assert.equal(source('packages/runtime/src/client.ts').includes('@vx-foundation/interop/svelte'), false);
  assert.equal(source('packages/runtime/src/client.ts').includes('createSvelteIsland'), false);
  const bundler = source('packages/bundler/src/interop.ts');
  const delivery = JSON.parse(source('quality/official-optional-libraries/phase-delivery-contract.json'));
  if (delivery.phases?.some((entry) => entry.id === 'P9')) {
    assert.ok(bundler.includes('`${host.adapter.id}/vite`'));
    assert.ok(bundler.includes('`${descriptor.framework}/client`'));
  } else {
    assert.ok(bundler.includes("'@vx-foundation/svelte/vite'"));
    assert.ok(bundler.includes("'@vx-foundation/svelte/client'"));
  }
  assert.ok(bundler.includes('VX_EXTERNAL_FRAMEWORK_NOT_ENABLED'));
  assert.equal(bundler.includes("from 'svelte'"), false);
  assert.equal(bundler.includes('@sveltejs/vite-plugin-svelte'), false);
});

test('P6 integration owns compilation, hydration, SSR, HMR and source-map hooks', () => {
  const adapter = source('packages/svelte/src/adapter.ts');
  for (const capability of ['compile', 'transform', 'ssr', 'hydration', 'hmr', 'source-map', 'diagnostics']) {
    assert.ok(adapter.includes(`'${capability}'`), `Svelte adapter is missing ${capability}`);
  }
  for (const token of ["import('./compiler.js')", "import('./ssr-runtime.js')", "import('./hmr.js')", "runtimeModule: '@vx-foundation/svelte/client'"]) {
    assert.ok(adapter.includes(token), `Svelte adapter is missing ${token}`);
  }
  const compiler = source('packages/svelte/src/compiler.ts');
  for (const token of ["from 'svelte/compiler'", 'generate: target', 'identitySourceMap', 'VX_SVELTE_COMPILE_ERROR']) {
    assert.ok(compiler.includes(token), `Svelte compiler is missing ${token}`);
  }
  assert.ok(source('packages/svelte/src/server.ts').includes("from 'svelte/server'"));
  assert.ok(source('packages/svelte/src/vite.ts').includes("from '@sveltejs/vite-plugin-svelte'"));
  assert.ok(source('packages/svelte/src/hmr.ts').includes('accepted: true'));
});

test('P6 dependency-injected bridge preserves hydration, update fallback and idempotent unmount', async () => {
  const compiledRoot = mkdtempSync(join(tmpdir(), 'vx-svelte-p6-'));
  try {
    const compile = spawnSync(process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm', [
      'exec', 'tsc',
      '--pretty', 'false', '--target', 'ES2022', '--module', 'NodeNext', '--moduleResolution', 'NodeNext',
      '--strict', '--skipLibCheck', '--declaration', 'false', '--sourceMap', 'false', '--lib', 'ES2022,DOM',
      '--outDir', compiledRoot, resolve(root, 'packages/svelte/src/testing.ts')
    ], { cwd: root, encoding: 'utf8', shell: process.platform === 'win32' });
    if (compile.status !== 0) throw new Error(`${compile.stdout}\n${compile.stderr}`);
    const { createSvelteIslandWithRuntime } = await import(pathToFileURL(join(compiledRoot, 'testing.js')).href);
    const calls = [];
    const target = { replaceChildren() { calls.push('clear'); } };
    const island = createSvelteIslandWithRuntime('Card', {
      mount(_component, options) { calls.push(`mount:${options.props.label}`); return {}; },
      hydrate(_component, options) { calls.push(`hydrate:${options.props.label}`); return {}; },
      unmount() { calls.push('unmount'); }
    }, { remountOnUpdate: true });
    const instance = island.mount(target, { label: 'one' }, { hydrate: true });
    instance.update({ label: 'two' });
    instance.destroy();
    instance.destroy();
    assert.deepEqual(calls, ['hydrate:one', 'unmount', 'clear', 'mount:two', 'unmount']);
  } finally {
    rmSync(compiledRoot, { recursive: true, force: true });
  }
});

test('P6 keeps compiler/bundler selectors only as deferred P8/P9 legacy', () => {
  const delivery = JSON.parse(source('quality/official-optional-libraries/phase-delivery-contract.json'));
  const compiler = source('packages/compiler/src/components/resolver.ts');
  const phase8Delivered = delivery.phases?.some((entry) => entry.id === 'P8');
  if (phase8Delivered) assert.doesNotMatch(compiler, /\b(?:react|vue|svelte)\b|\.tsx|\.jsx|\.vue|\.svelte/i);
  else assert.ok(compiler.includes("return 'svelte'"));
  const phase9Delivered = delivery.phases?.some((entry) => entry.id === 'P9');
  if (phase9Delivered) assert.ok(!source('packages/bundler/src/interop.ts').includes('usage.svelte'));
  else assert.ok(source('packages/bundler/src/interop.ts').includes('usage.svelte'));
});

test('P6 boundary remains monotonic when P7 retires the closed framework union', () => {
  const framework = source('packages/interop/src/framework.ts');
  const delivery = JSON.parse(source('quality/official-optional-libraries/phase-delivery-contract.json'));
  const phase7 = delivery.phases?.find((entry) => entry.id === 'P7');
  if (phase7) {
    assert.match(framework, /readonly framework: string/);
    assert.doesNotMatch(framework, /\b(?:react|vue|svelte)\b/i);
  } else {
    assert.ok(framework.includes("'react' | 'vue' | 'svelte'"));
  }
  assert.equal(source('packages/interop/package.json').includes('"./react"'), false);
  assert.equal(source('packages/interop/package.json').includes('"./vue"'), false);
  assert.equal(source('packages/interop/package.json').includes('"./svelte"'), false);
});
