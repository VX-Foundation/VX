import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import test from 'node:test';

const root = resolve(import.meta.dirname, '..', '..');
const manifest = JSON.parse(readFileSync(resolve(root, 'packages/react/package.json'), 'utf8'));

function source(path) { return readFileSync(resolve(root, path), 'utf8'); }

test('P4 publishes React as an explicit external-framework Official Optional Library', () => {
  assert.equal(manifest.name, '@vx-foundation/react');
  assert.equal(manifest.vx?.optionalLibrary?.kind, 'external-framework');
  assert.equal(manifest.vx?.optionalLibrary?.adapter?.abiVersion, 1);
  assert.equal(manifest.vx?.optionalLibrary?.adapter?.entrypoint, './adapter');
  assert.equal(manifest.exports?.['./adapter']?.import, './dist/adapter.js');
  assert.equal(manifest.exports?.['./client']?.import, './dist/client.js');
  assert.equal(manifest.exports?.['./server']?.import, './dist/server.js');
  assert.equal(manifest.exports?.['./vite']?.import, './dist/vite.js');
});

test('P4 one-install package owns React runtime and native Vite tooling', () => {
  assert.equal(manifest.dependencies?.react, '19.2.8');
  assert.equal(manifest.dependencies?.['react-dom'], '19.2.8');
  assert.equal(manifest.dependencies?.['@vitejs/plugin-react'], '4.7.0');
  assert.equal(manifest.dependencies?.typescript, 'catalog:');
  for (const packagePath of [
    'packages/core/package.json',
    'packages/compiler/package.json',
    'packages/bundler/package.json',
    'packages/runtime/package.json',
    'packages/interop/package.json'
  ]) {
    const candidate = JSON.parse(source(packagePath));
    const dependencies = { ...candidate.dependencies, ...candidate.optionalDependencies, ...candidate.peerDependencies };
    for (const forbidden of ['react', 'react-dom', '@vitejs/plugin-react']) {
      assert.equal(Object.prototype.hasOwnProperty.call(dependencies, forbidden), false, `${packagePath} owns ${forbidden}`);
    }
  }
});

test('P4 frozen lock owns the complete React integration resolution roots', () => {
  const lockfile = source('pnpm-lock.yaml');
  for (const token of [
    "specifier: 4.7.0",
    "@vitejs/plugin-react@4.7.0(supports-color@7.2.0)(vite@6.4.6(@types/node@24.13.3)(jiti@2.7.0)(lightningcss@1.33.0))",
    "'@vitejs/plugin-react@4.7.0':",
    "react@19.2.8:",
    "react-dom@19.2.8:",
    "react-dom@19.2.8(react@19.2.8):",
    "scheduler@0.27.0:",
    "react-refresh@0.17.0:",
    "'@babel/core@7.29.7':"
  ]) assert.ok(lockfile.includes(token), `pnpm-lock.yaml is missing ${token}`);
});

test('P4 retires the React bridge from interop/runtime and routes generated islands through the optional package', () => {
  assert.equal(manifest.name, '@vx-foundation/react');
  assert.equal(source('packages/interop/package.json').includes('"./react"'), false);
  assert.equal(source('packages/runtime/src/client.ts').includes('@vx-foundation/interop/react'), false);
  const bundler = source('packages/bundler/src/interop.ts');
  const delivery = JSON.parse(source('quality/official-optional-libraries/phase-delivery-contract.json'));
  if (delivery.phases?.some((entry) => entry.id === 'P9')) {
    assert.ok(bundler.includes('`${host.adapter.id}/vite`'));
    assert.ok(bundler.includes('`${descriptor.framework}/client`'));
    assert.ok(bundler.includes('createExternalFrameworkVitePlugin'));
    assert.ok(bundler.includes('createExternalIsland'));
  } else {
    assert.ok(bundler.includes("'@vx-foundation/react/vite'"));
    assert.ok(bundler.includes("'@vx-foundation/react/client'"));
  }
  assert.ok(bundler.includes('VX_EXTERNAL_FRAMEWORK_NOT_ENABLED'));
  assert.equal(bundler.includes("from 'react'"), false);
  assert.equal(bundler.includes('react-dom/client'), false);
});

test('P4 integration owns hydration, server rendering and native Vite toolchain entrypoints', () => {
  assert.ok(source('packages/react/src/client.ts').includes("from 'react-dom/client'"));
  assert.ok(source('packages/react/src/server.ts').includes("from 'react-dom/server'"));
  assert.ok(source('packages/react/src/vite.ts').includes("from '@vitejs/plugin-react'"));
  const adapter = source('packages/react/src/adapter.ts');
  assert.ok(source('packages/react/src/source-contract.ts').includes("'.tsx'"));
  assert.ok(source('packages/react/src/source-contract.ts').includes("'.jsx'"));
  for (const capability of ['compile', 'transform', 'ssr', 'hydration', 'hmr', 'source-map', 'diagnostics']) {
    assert.ok(adapter.includes(`'${capability}'`), `React adapter is missing ${capability}`);
  }
  assert.ok(adapter.includes("runtimeModule: '@vx-foundation/react/client'"));
  assert.ok(adapter.includes("import('./compiler.js')"));
  assert.ok(adapter.includes("import('./ssr-runtime.js')"));
  assert.ok(adapter.includes("import('./hmr.js')"));
  assert.ok(adapter.includes('VX_REACT_SOURCE_EXTENSION_UNSUPPORTED'));
  const compiler = source('packages/react/src/compiler.ts');
  assert.ok(compiler.includes("from 'typescript'"));
  assert.ok(compiler.includes('ts.transpileModule'));
  assert.ok(compiler.includes('ts.JsxEmit.ReactJSX'));
  assert.ok(compiler.includes('identitySourceMap'));
  assert.ok(source('packages/react/src/hmr.ts').includes('accepted: true'));
  assert.ok(source('packages/react/src/ssr-runtime.ts').includes('renderReactModuleExternal'));
});

test('P4 dependency-injected bridge preserves hydrate, update and unmount behavior', async () => {
  const compiledRoot = mkdtempSync(join(tmpdir(), 'vx-react-p4-'));
  try {
    const compile = spawnSync(process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm', [
      'exec', 'tsc',
      '--pretty', 'false', '--target', 'ES2022', '--module', 'NodeNext', '--moduleResolution', 'NodeNext',
      '--strict', '--skipLibCheck', '--declaration', 'false', '--sourceMap', 'false',
      '--outDir', compiledRoot, resolve(root, 'packages/react/src/testing.ts')
    ], { cwd: root, encoding: 'utf8', shell: process.platform === 'win32' });
    if (compile.status !== 0) throw new Error(`${compile.stdout}\n${compile.stderr}`);
    const { createReactIslandWithRuntime } = await import(pathToFileURL(join(compiledRoot, 'testing.js')).href);
    const calls = [];
    const rootHandle = { render() { calls.push('render'); }, unmount() { calls.push('unmount'); } };
    const island = createReactIslandWithRuntime('Component', {
      react: { createElement(component, props) { return { component, props }; } },
      client: {
        createRoot() { calls.push('create'); return rootHandle; },
        hydrateRoot() { calls.push('hydrate'); return rootHandle; }
      }
    });
    const instance = island.mount({}, { count: 1 }, { hydrate: true });
    instance.update({ count: 2 });
    instance.destroy();
    assert.deepEqual(calls, ['hydrate', 'render', 'unmount']);
  } finally {
    rmSync(compiledRoot, { recursive: true, force: true });
  }
});

test('P4 preserves the P8/P9 boundary monotonically', () => {
  const delivery = JSON.parse(source('quality/official-optional-libraries/phase-delivery-contract.json'));
  const resolver = source('packages/compiler/src/components/resolver.ts');
  if (delivery.phases?.some((entry) => entry.id === 'P8')) assert.doesNotMatch(resolver, /\b(?:react|vue|svelte)\b|\.tsx|\.jsx|\.vue|\.svelte/i);
  else assert.ok(resolver.includes("return 'react'"));
  const phase9Delivered = delivery.phases?.some((entry) => entry.id === 'P9');
  if (phase9Delivered) assert.ok(!source('packages/bundler/src/interop.ts').includes('usage.react'));
  else assert.ok(source('packages/bundler/src/interop.ts').includes('usage.react'));
});
