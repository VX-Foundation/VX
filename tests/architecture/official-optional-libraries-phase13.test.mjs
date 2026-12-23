import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import test from 'node:test';

const root = resolve(import.meta.dirname, '..', '..');
const source = (path) => readFileSync(resolve(root, path), 'utf8');
const json = (path) => JSON.parse(source(path));

async function loadTestingBridges() {
  const out = mkdtempSync(join(tmpdir(), 'vx-p13-bridges-'));
  const files = ['react', 'vue', 'svelte'].map((name) => resolve(root, `packages/${name}/src/testing.ts`));
  const result = spawnSync(process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm', [
    'exec', 'tsc',
    '--pretty', 'false', '--target', 'ES2022', '--module', 'NodeNext', '--moduleResolution', 'NodeNext',
    '--strict', '--skipLibCheck', '--declaration', 'false', '--sourceMap', 'false', '--outDir', out, ...files
  ], { cwd: root, encoding: 'utf8', shell: process.platform === 'win32' });
  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
  const modules = {};
  for (const name of ['react', 'vue', 'svelte']) {
    modules[name] = await import(`${pathToFileURL(join(out, name, 'src/testing.js')).href}?${Date.now()}`);
  }
  return { modules, cleanup: () => rmSync(out, { recursive: true, force: true }) };
}

test('P13 defines one VX-owned External Island lifecycle boundary', () => {
  const contract = source('packages/interop/src/external.ts');
  assert.match(contract, /EXTERNAL_ISLAND_BOUNDARY_VERSION = 1/);
  assert.match(contract, /ExternalIslandActivationMode = 'mount' \| 'hydrate'/);
  assert.match(contract, /assertExternalIslandHost/);
  assert.match(contract, /VX_EXTERNAL_ISLAND_HOST_MISMATCH/);
  assert.match(contract, /VX_EXTERNAL_HYDRATION_BOUNDARY_INVALID/);
});

test('P13 server SSR delegates only inner HTML while VX owns registration and strategy', () => {
  const compiler = source('packages/compiler/src/codegen/server.ts');
  const runtime = `${source('packages/runtime/src/server-platform/render.ts')}\n${source('packages/runtime/src/server-platform/render-markup.ts')}`;
  const bundler = source('packages/bundler/src/interop.ts');
  assert.match(compiler, /import \{ renderExternal as \$\{local\} \}/);
  assert.match(compiler, /data-vx-external-ssr/);
  assert.match(compiler, /await \$\{renderer\}\(\$\{props\}\)/);
  assert.match(compiler, /renderExternalIsland\(/);
  assert.match(runtime, /export function renderExternalIsland/);
  assert.match(runtime, /strategy === 'none' \|\| context\.hydration === 'none'/);
  assert.match(runtime, /return renderIsland\(context, moduleId, props, html, strategy\)/);
  assert.match(bundler, /target: 'client' \| 'server'/);
  assert.match(bundler, /\/server`/);
  assert.match(bundler, /renderExternal as __vxRenderExternalComponent/);
  assert.match(bundler, /VX_EXTERNAL_SSR_RESULT_INVALID/);
});

test('P13 hydration preserves server DOM and requests hydrate mode', () => {
  const runtime = source('packages/runtime/src/external-islands.ts');
  const start = runtime.indexOf('export function activateExternalHydrationIsland');
  const end = runtime.indexOf('\nfunction assertExternalModule', start);
  const hydration = runtime.slice(start, end);
  assert.ok(start >= 0 && end > start);
  assert.doesNotMatch(hydration, /replaceChildren\(/, 'SSR hydration must not delete server DOM');
  assert.match(hydration, /assertExternalIslandHost\(target, \{ \.\.\.module\.__vxExternal,[\s\S]*'hydrate'\)/);
  assert.match(hydration, /\{ hydrate: true \}/);
  assert.match(source('packages/runtime/src/islands.ts'), /status: 'hydrated'/);
});

test('P13 React Vue and Svelte bridges execute their native hydration paths', async () => {
  const { modules, cleanup } = await loadTestingBridges();
  try {
    const target = {};
    let reactHydrate = 0;
    let reactMount = 0;
    const react = modules.react.createReactIslandWithRuntime({}, {
      react: { createElement: () => ({}) },
      client: {
        createRoot: () => { reactMount += 1; return { render() {}, unmount() {} }; },
        hydrateRoot: () => { reactHydrate += 1; return { render() {}, unmount() {} }; }
      }
    });
    react.mount(target, {}, { hydrate: true }).destroy();
    assert.equal(reactHydrate, 1);
    assert.equal(reactMount, 0);

    let vueSSR = 0;
    let vueClient = 0;
    let vueHydrateFlag;
    const vueApp = { mount(_target, hydrate) { vueHydrateFlag = hydrate; }, unmount() {} };
    const vue = modules.vue.createVueIslandWithRuntime({}, {
      reactive: (value) => value,
      createApp: () => { vueClient += 1; return vueApp; },
      createSSRApp: () => { vueSSR += 1; return vueApp; }
    });
    vue.mount(target, {}, { hydrate: true }).destroy();
    assert.equal(vueSSR, 1);
    assert.equal(vueClient, 0);
    assert.equal(vueHydrateFlag, true);

    let svelteHydrate = 0;
    let svelteMount = 0;
    const svelte = modules.svelte.createSvelteIslandWithRuntime({}, {
      mount: () => { svelteMount += 1; return {}; },
      hydrate: () => { svelteHydrate += 1; return {}; },
      unmount() {}
    });
    svelte.mount(target, {}, { hydrate: true }).destroy();
    assert.equal(svelteHydrate, 1);
    assert.equal(svelteMount, 0);
  } finally { cleanup(); }
});

test('P13 official integrations expose identical generic client/server lifecycle entrypoints', () => {
  for (const name of ['react', 'vue', 'svelte']) {
    assert.match(source(`packages/${name}/src/client.ts`), /createExternalIsland/);
    assert.match(source(`packages/${name}/src/client.ts`), /as mountExternal/);
    assert.match(source(`packages/${name}/src/server.ts`), /as renderExternal/);
    const adapter = source(`packages/${name}/src/adapter.ts`);
    assert.match(adapter, /mountExport: 'mountExternal'/);
    assert.match(adapter, /hydrateExport: 'mountExternal'/);
  }
});

test('P13 optional integrations cannot take ownership of VX global lifecycle', () => {
  const forbidden = /@vx-foundation\/(?:router|runtime|server|core|bundler|render(?:-fabric)?)(?:\/|['"])/;
  for (const name of ['react', 'vue', 'svelte']) {
    for (const file of ['adapter.ts', 'client.ts', 'server.ts', 'ssr-runtime.ts']) {
      assert.doesNotMatch(source(`packages/${name}/src/${file}`), forbidden, `${name}/${file} imports a VX-owned global lifecycle package`);
    }
  }
});

test('P13 contract historically defers DevTools until the governed Phase 14 delivery', () => {
  const delivery = json('quality/official-optional-libraries/phase-delivery-contract.json');
  assert.ok(delivery.phases?.some((entry) => entry.id === 'P13'));
  const phase14 = delivery.phases?.find((entry) => entry.id === 'P14');
  if (phase14) assert.equal(phase14.devtools?.applicable, true);
  const evidence = json('quality/official-optional-libraries/phase13-ssr-islands-hydration-contract.json');
  assert.equal(evidence.rules.vxOwnsRoutingAndGlobalLifecycle, true);
  assert.equal(evidence.rules.optionalLibrariesOwnOnlyBoundaryRendering, true);
  assert.equal(evidence.rules.phase14DevtoolsNotImplemented, true);
});
