import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import test from 'node:test';

const root = resolve(import.meta.dirname, '..', '..');
const manifest = JSON.parse(readFileSync(resolve(root, 'packages/vue/package.json'), 'utf8'));
const source = (path) => readFileSync(resolve(root, path), 'utf8');

test('P5 publishes Vue as an explicit external-framework Official Optional Library', () => {
  assert.equal(manifest.name, '@vx-foundation/vue');
  assert.equal(manifest.vx?.optionalLibrary?.kind, 'external-framework');
  assert.equal(manifest.vx?.optionalLibrary?.adapter?.abiVersion, 1);
  assert.equal(manifest.vx?.optionalLibrary?.adapter?.entrypoint, './adapter');
  for (const entry of ['./adapter', './client', './server', './vite', './testing']) assert.ok(manifest.exports?.[entry]);
});

test('P5 one-install package owns Vue runtime, SFC compiler and native Vite tooling', () => {
  assert.equal(manifest.dependencies?.vue, '3.5.47');
  assert.equal(manifest.dependencies?.['@vitejs/plugin-vue'], '5.2.4');
  assert.equal(manifest.dependencies?.typescript, 'catalog:');
  for (const packagePath of [
    'packages/core/package.json', 'packages/compiler/package.json', 'packages/bundler/package.json',
    'packages/runtime/package.json', 'packages/interop/package.json'
  ]) {
    const candidate = JSON.parse(source(packagePath));
    const dependencies = { ...candidate.dependencies, ...candidate.optionalDependencies, ...candidate.peerDependencies };
    for (const forbidden of ['vue', '@vitejs/plugin-vue', '@vue/compiler-sfc', '@vue/server-renderer']) {
      assert.equal(Object.prototype.hasOwnProperty.call(dependencies, forbidden), false, `${packagePath} owns ${forbidden}`);
    }
  }
});

test('P5 retires the Vue bridge from interop/runtime and routes generated islands through the optional package', () => {
  assert.equal(source('packages/interop/package.json').includes('"./vue"'), false);
  assert.equal(source('packages/runtime/src/client.ts').includes('@vx-foundation/interop/vue'), false);
  assert.equal(source('packages/runtime/src/client.ts').includes('createVueIsland'), false);
  const bundler = source('packages/bundler/src/interop.ts');
  const delivery = JSON.parse(source('quality/official-optional-libraries/phase-delivery-contract.json'));
  if (delivery.phases?.some((entry) => entry.id === 'P9')) {
    assert.ok(bundler.includes('`${host.adapter.id}/vite`'));
    assert.ok(bundler.includes('`${descriptor.framework}/client`'));
  } else {
    assert.ok(bundler.includes("'@vx-foundation/vue/vite'"));
    assert.ok(bundler.includes("'@vx-foundation/vue/client'"));
  }
  assert.ok(bundler.includes('VX_EXTERNAL_FRAMEWORK_NOT_ENABLED'));
  assert.equal(bundler.includes("from 'vue'"), false);
});

test('P5 integration owns SFC compilation, hydration, SSR, HMR and source-map hooks', () => {
  const adapter = source('packages/vue/src/adapter.ts');
  for (const capability of ['compile', 'transform', 'ssr', 'hydration', 'hmr', 'source-map', 'diagnostics']) {
    assert.ok(adapter.includes(`'${capability}'`), `Vue adapter is missing ${capability}`);
  }
  for (const token of ["import('./compiler.js')", "import('./ssr-runtime.js')", "import('./hmr.js')", "runtimeModule: '@vx-foundation/vue/client'"]) {
    assert.ok(adapter.includes(token), `Vue adapter is missing ${token}`);
  }
  const compiler = source('packages/vue/src/compiler.ts');
  for (const token of ["from 'vue/compiler-sfc'", 'compileScript', 'compileTemplate', 'rewriteDefault', 'stableScopeId', 'identitySourceMap']) {
    assert.ok(compiler.includes(token), `Vue compiler is missing ${token}`);
  }
  assert.ok(source('packages/vue/src/server.ts').includes("from 'vue/server-renderer'"));
  assert.ok(source('packages/vue/src/vite.ts').includes("from '@vitejs/plugin-vue'"));
  assert.ok(source('packages/vue/src/hmr.ts').includes('accepted: true'));
});

test('P5 dependency-injected Vue bridge preserves hydration, reactive update and idempotent unmount', async () => {
  const compiledRoot = mkdtempSync(join(tmpdir(), 'vx-vue-p5-'));
  try {
    const compile = spawnSync(process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm', [
      'exec', 'tsc',
      '--pretty', 'false', '--target', 'ES2022', '--module', 'NodeNext', '--moduleResolution', 'NodeNext',
      '--strict', '--skipLibCheck', '--declaration', 'false', '--sourceMap', 'false', '--lib', 'ES2022,DOM',
      '--outDir', compiledRoot, resolve(root, 'packages/vue/src/testing.ts')
    ], { cwd: root, encoding: 'utf8', shell: process.platform === 'win32' });
    if (compile.status !== 0) throw new Error(`${compile.stdout}\n${compile.stderr}`);
    const { createVueIslandWithRuntime } = await import(pathToFileURL(join(compiledRoot, 'testing.js')).href);
    const state = {};
    const calls = [];
    const island = createVueIslandWithRuntime('Card', {
      reactive(value) { Object.assign(state, value); return state; },
      createApp() { return { mount() { calls.push('mount'); }, unmount() { calls.push('unmount'); } }; },
      createSSRApp() { return { mount() { calls.push('hydrate'); }, unmount() { calls.push('unmount'); } }; }
    });
    const instance = island.mount({}, { label: 'one', removed: true }, { hydrate: true });
    instance.update({ label: 'two' });
    instance.destroy();
    instance.destroy();
    assert.deepEqual(state, { label: 'two' });
    assert.deepEqual(calls, ['hydrate', 'unmount']);
  } finally {
    rmSync(compiledRoot, { recursive: true, force: true });
  }
});

test('P5 keeps compiler/bundler selectors only as deferred P8/P9 legacy', () => {
  const delivery = JSON.parse(source('quality/official-optional-libraries/phase-delivery-contract.json'));
  const compiler = source('packages/compiler/src/components/resolver.ts');
  const phase8Delivered = delivery.phases?.some((entry) => entry.id === 'P8');
  if (phase8Delivered) assert.doesNotMatch(compiler, /\b(?:react|vue|svelte)\b|\.tsx|\.jsx|\.vue|\.svelte/i);
  else assert.ok(compiler.includes("return 'vue'"));
  const phase9Delivered = delivery.phases?.some((entry) => entry.id === 'P9');
  if (phase9Delivered) assert.ok(!source('packages/bundler/src/interop.ts').includes('usage.vue'));
  else assert.ok(source('packages/bundler/src/interop.ts').includes('usage.vue'));
  const phase7Delivered = delivery.phases?.some((entry) => entry.id === 'P7');
  if (phase7Delivered) assert.doesNotMatch(source('packages/interop/src/framework.ts'), /\b(?:react|vue|svelte)\b/i);
  else assert.equal(source('packages/interop/src/framework.ts').includes("'vue'"), true);
});

test('P5 preserves the P6 boundary without blocking an explicitly delivered P6 extraction', () => {
  const delivery = JSON.parse(source('quality/official-optional-libraries/phase-delivery-contract.json'));
  const phase6Delivered = delivery.phases?.some((entry) => entry.id === 'P6');
  if (!phase6Delivered) {
    assert.ok(source('packages/interop/package.json').includes('"./svelte"'));
    assert.ok(source('packages/runtime/src/client.ts').includes('createSvelteIsland'));
    assert.ok(source('packages/bundler/src/interop.ts').includes('@sveltejs/vite-plugin-svelte'));
    return;
  }
  assert.equal(source('packages/interop/package.json').includes('"./svelte"'), false);
  assert.equal(source('packages/runtime/src/client.ts').includes('createSvelteIsland'), false);
  if (delivery.phases?.some((entry) => entry.id === 'P9')) assert.ok(source('packages/bundler/src/interop.ts').includes('`${host.adapter.id}/vite`'));
  else assert.ok(source('packages/bundler/src/interop.ts').includes('@vx-foundation/svelte/vite'));
  assert.ok(source('packages/svelte/package.json').includes('"@vx-foundation/svelte"'));
});
