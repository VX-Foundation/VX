import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import test from 'node:test';

const root = resolve(import.meta.dirname, '..', '..');
const source = (path) => readFileSync(resolve(root, path), 'utf8');
const json = (path) => JSON.parse(source(path));

test('P14 adds one neutral External Framework DevTools protocol stream', () => {
  const protocol = source('packages/devtools/src/protocol.ts');
  const store = source('packages/devtools/src/store.ts');
  const runtime = source('packages/runtime/src/devtools.ts');
  assert.match(protocol, /'external-framework'/);
  assert.match(protocol, /externalFramework: readonly DevtoolsEvent\[\]/);
  assert.match(protocol, /mode: 'none' \| 'active'/);
  assert.match(store, /#externalFramework/);
  assert.match(store, /event\.category === 'external-framework'/);
  assert.match(runtime, /'external-framework'/);
});

test('P14 development manifest reports metadata without executing adapter code', () => {
  const bundler = source('packages/bundler/src/interop.ts');
  const start = bundler.indexOf('export function describeExternalFrameworkForDevtools');
  const end = bundler.indexOf('/** Resolves only external components', start);
  assert.ok(start >= 0 && end > start);
  const helper = bundler.slice(start, end);
  assert.match(helper, /discoverExternalFrameworkApplicationState/);
  assert.match(helper, /packageVersion/);
  assert.match(helper, /adapter\.abiVersion/);
  assert.match(helper, /adapter\?\.extensions/);
  assert.doesNotMatch(helper, /await import|importProjectModule|createExternalFrameworkVitePlugin/);
  const plugin = source('packages/bundler/src/plugin-helpers.ts');
  assert.match(plugin, /externalFramework: describeExternalFrameworkForDevtools/);
});

test('P14 runtime reports common mount hydration failure and disposal lifecycle', () => {
  const external = source('packages/runtime/src/external-islands.ts');
  const islands = source('packages/runtime/src/islands.ts');
  for (const token of ["'external-framework', 'register'", "'server-only'", "status: 'mounted'", 'durationMs', 'VX_EXTERNAL_ISLAND_ACTIVATION_FAILED', "'external-framework', 'remove'"]) {
    assert.ok(external.includes(token), `missing external-islands telemetry '${token}'`);
  }
  assert.match(islands, /'external-framework', 'update'/);
  assert.match(islands, /status: 'hydrated'/);
  assert.match(islands, /durationMs/);
  assert.match(islands, /VX_EXTERNAL_ISLAND_ACTIVATION_FAILED/);
});

test('P14 inspector aggregates None active metadata island states hydration cost and diagnostics', async () => {
  const out = mkdtempSync(join(root, 'packages/devtools', '.p14-devtools-'));
  const result = spawnSync(process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm', [
    'exec', 'tsc',
    '--pretty', 'false', '--target', 'ES2022', '--module', 'NodeNext', '--moduleResolution', 'NodeNext', '--strict', '--skipLibCheck',
    '--lib', 'ES2022,DOM', '--declaration', 'false', '--sourceMap', 'false', '--outDir', out,
    'packages/devtools/src/protocol.ts', 'packages/devtools/src/inspector.ts', 'packages/devtools/src/external-framework.ts'
  ], { cwd: root, encoding: 'utf8', shell: process.platform === 'win32' });
  try {
    assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
    const module = await import(`${pathToFileURL(join(out, 'external-framework.js')).href}?${Date.now()}`);
    const adapterId = '@vx-foundation/example-adapter';
    const manifest = {
      version: 1, generatedAt: 1, applicationId: 'app',
      externalFramework: { mode: 'active', adapterId, integrationVersion: '0.2.0', adapterAbiVersion: 1, extensions: ['.example'] },
      routes: [],
      components: [
        { id: 'external:1', name: 'One', file: 'One.example', kind: 'interop', interactive: true, sourceBytes: 1, cssBytes: 0, dependencies: [], queries: [], sources: [], external: { framework: adapterId, owner: 'external-adapter' } },
        { id: 'external:2', name: 'Two', file: 'Two.example', kind: 'interop', interactive: true, sourceBytes: 1, cssBytes: 0, dependencies: [], queries: [], sources: [], external: { framework: adapterId, owner: 'external-adapter' } },
        { id: 'external:3', name: 'Three', file: 'Three.example', kind: 'interop', interactive: true, sourceBytes: 1, cssBytes: 0, dependencies: [], queries: [], sources: [], external: { framework: adapterId, owner: 'external-adapter' } }
      ]
    };
    const state = { hydration: 'islands', islands: [
      { id: 'island:1', moduleId: 'external:1', strategy: 'visible', props: {} },
      { id: 'island:2', moduleId: 'external:2', strategy: 'lazy', props: {} }
    ] };
    const hosts = [
      { dataset: { vxExternalFramework: adapterId, vxExternalModule: 'external:1' }, previousSibling: { nodeType: 8, nodeValue: 'vx:island:island:1:start' } },
      { dataset: { vxExternalFramework: adapterId, vxExternalModule: 'external:2' }, previousSibling: { nodeType: 8, nodeValue: 'vx:island:island:2:start' } },
      { dataset: { vxExternalFramework: adapterId, vxExternalModule: 'external:3' } }
    ];
    const documentTarget = {
      getElementById(id) { return id === '__VX_STATE__' ? { textContent: JSON.stringify(state) } : undefined; },
      querySelector(selector) { return selector === '#vx-app' ? { dataset: { vxSsr: '/' } } : undefined; },
      querySelectorAll() { return hosts; },
      defaultView: { location: { pathname: '/' } }
    };
    const snapshot = {
      protocolVersion: 1, applicationId: 'app', sequence: 4, entities: [], metrics: [], hmr: [], build: [], serverPayloads: [], renderFabric: [], pwa: [],
      diagnostics: [{ sequence: 3, timestamp: 30, category: 'diagnostic', type: 'error', id: 'd1', payload: { scope: 'external-framework', code: 'VX_EXTERNAL_SAMPLE', severity: 'error', message: 'sample' } }],
      externalFramework: [
        { sequence: 1, timestamp: 10, category: 'external-framework', type: 'update', id: 'island:1', payload: { adapterId, moduleId: 'external:1', strategy: 'visible', status: 'hydrated', durationMs: 4 } },
        { sequence: 2, timestamp: 20, category: 'external-framework', type: 'update', id: 'client:1', payload: { adapterId, moduleId: 'external:client', source: 'Client.example', strategy: 'load', status: 'mounted', durationMs: 2 } }
      ]
    };
    const inspected = module.inspectExternalFramework(manifest, snapshot, documentTarget);
    assert.equal(inspected.integration.adapterId, adapterId);
    assert.equal(inspected.integration.integrationVersion, '0.2.0');
    assert.deepEqual(inspected.counts, { total: 4, hydrated: 1, lazy: 1, serverOnly: 1, mounted: 1, errors: 0 });
    assert.equal(inspected.hydration.samples, 2);
    assert.equal(inspected.hydration.totalMs, 6);
    assert.equal(inspected.hydration.averageMs, 3);
    assert.equal(inspected.diagnostics[0]?.code, 'VX_EXTERNAL_SAMPLE');

    // One module may occur in a hydration range, in SSR-only siblings, and on a client host.
    const repeated = { vxExternalFramework: adapterId, vxExternalModule: 'external:1' };
    hosts.unshift({ dataset: repeated }, { dataset: repeated }, { dataset: { ...repeated, vxExternalInstance: 'client-host' } });
    snapshot.externalFramework.push({ sequence: 5, timestamp: 50, category: 'external-framework', type: 'update',
      id: 'external:1:client-host', payload: { adapterId, moduleId: 'external:1', status: 'mounted' } });
    const mixed = module.inspectExternalFramework(manifest, snapshot, documentTarget);
    assert.equal(mixed.counts.total, 7);
    assert.equal(mixed.counts.serverOnly, 3);
    assert.equal(mixed.counts.mounted, 2);

    const pure = module.inspectExternalFramework({ version: 1, generatedAt: 1, applicationId: 'pure', externalFramework: { mode: 'none' }, components: [], routes: [] }, { ...snapshot, externalFramework: [], diagnostics: [] }, { ...documentTarget, getElementById() { return undefined; }, querySelectorAll() { return []; } });
    assert.equal(pure.integration.mode, 'none');
    assert.equal(pure.counts.total, 0);
  } finally { rmSync(out, { recursive: true, force: true }); }
});

test('P14 overlay exposes the dedicated External Framework area', () => {
  const overlay = source('packages/devtools/src/overlay-ui.ts') + source('packages/devtools/src/overlay-tabs-data.ts');
  assert.match(overlay, /id: 'external-framework', label: 'External/);
  assert.match(overlay, /section\('External Framework/);
  for (const label of ['Integration version', 'Adapter ABI', 'Owned extensions', 'Hydration cost', 'Server-only', 'Adapter diagnostics']) assert.ok(overlay.includes(label));
});

test('P14 DevTools implementation remains framework-neutral', () => {
  const forbiddenNames = /\b(?:react|vue|svelte)\b/i;
  const forbiddenImports = /@vx-foundation\/(?:react|vue|svelte)/;
  for (const file of ['packages/devtools/src/external-framework.ts','packages/devtools/src/overlay.ts','packages/runtime/src/devtools.ts']) {
    const text = source(file);
    assert.doesNotMatch(text, forbiddenImports, `${file} imports a concrete optional integration`);
    assert.doesNotMatch(text, forbiddenNames, `${file} contains a concrete framework taxonomy`);
  }
});

test('P14 remains historically accurate after Phase 15 security delivery', () => {
  const delivery = json('quality/official-optional-libraries/phase-delivery-contract.json');
  assert.ok(delivery.phases?.some((entry) => entry.id === 'P14'));
  const p15 = delivery.phases?.some((entry) => entry.id === 'P15');
  const evidence = json('quality/official-optional-libraries/phase14-devtools-external-framework-contract.json');
  assert.equal(evidence.rules.pureVXDisplaysNone, true);
  assert.equal(evidence.rules.devtoolsDoesNotImportFrameworkInternals, true);
  assert.equal(evidence.rules.phase15SecurityHardeningNotImplemented, !p15);
});
