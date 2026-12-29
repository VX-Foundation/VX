import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { componentInclusionReasons, createDevtoolsBridge, currentRoute, installGlobalDevtoolsBridge } from '../packages/devtools/dist/index.js';
import { VXLanguageService } from '../packages/tooling/dist/index.js';
import { derive, effect, flushScheduler, state } from '../packages/runtime/dist/index.js';
import { vitePluginVX } from '../packages/bundler/dist/plugin.js';
const bridge = createDevtoolsBridge('phase18');
const uninstall = installGlobalDevtoolsBridge(bridge);
const disposeState = bridge.register({ id: 'state:count', category: 'state', name: 'count', value: 0 });
bridge.update('state:count', 'state', { value: 2, status: 'ready' });
bridge.measure({ category: 'performance', name: 'render', value: 2.5, unit: 'ms' });
bridge.emit('diagnostic', 'error', 'diagnostic:test', { severity: 'error', code: 'VX_TEST', message: 'failure', authorization: 'Bearer private' });
bridge.emit('build', 'snapshot', 'build:test', { message: 'Ready' });
bridge.emit('render-fabric', 'snapshot', 'render:test', { cache: 'HIT', secret: 'private' });
const observed = bridge.snapshot();
assert.equal(observed.entities[0]?.value, 2);
assert.equal(observed.metrics.length, 1);
assert.equal(observed.diagnostics.length, 1);
assert.equal(observed.build.length, 1);
assert.equal(observed.renderFabric.length, 1);
assert.equal(observed.diagnostics[0]?.payload?.authorization, '[redacted]');
assert.equal(observed.renderFabric[0]?.payload?.secret, '[redacted]');
disposeState(); uninstall();
assert.equal(bridge.snapshot().entities.length, 0);

const component = { id: 'cmp:product', name: 'Product', file: 'src/pages/products/[id]/page.vx', kind: 'component', interactive: true, sourceBytes: 100, cssBytes: 20, dependencies: [], queries: [], sources: [] };
const manifest = { version: 1, generatedAt: Date.now(), applicationId: 'phase18', components: [component], routes: [{ id: 'route:product', path: '/products/:id', page: component.file, layouts: ['src/layout.vx'], render: 'server', hydration: 'islands', streaming: 'auto', preload: 'intent', generation: 'request', queries: [], actions: [], metadata: {} }] };
assert.equal(currentRoute(manifest, '/products/42')?.id, 'route:product');
assert.deepEqual(componentInclusionReasons(component, manifest), ['contains client-interactive behavior', 'page for route /products/:id']);

const reactiveBridge = createDevtoolsBridge('phase18-reactivity');
const uninstallReactive = installGlobalDevtoolsBridge(reactiveBridge);
const count = state(1);
const doubled = derive(() => count.value * 2);
const reactiveEffect = effect(() => { void doubled.value; }, { label: 'watch doubled' });
count.value = 2;
await flushScheduler();
void doubled.value;
const reactiveSnapshot = reactiveBridge.snapshot();
assert.deepEqual(reactiveSnapshot.entities.find((entity) => entity.category === 'derive')?.metadata?.dependencies, ['state:1']);
assert.deepEqual(reactiveSnapshot.entities.find((entity) => entity.category === 'effect')?.metadata?.dependencies, ['derive:2']);
reactiveEffect.dispose(); doubled.dispose(); count.dispose(); uninstallReactive();


const entryRoot = mkdtempSync(join(tmpdir(), 'vx-phase18-devtools-'));
try {
  mkdirSync(join(entryRoot, 'src/pages'), { recursive: true });
  writeFileSync(join(entryRoot, 'src/pages/page.vx'), '#view\nView { Text("Hello") }\n#end view\n');
  // DevTools are an optional package: the development entry loads them only in a project that installed them.
  const withoutDevtools = await (async () => {
    const plugin = vitePluginVX({ root: entryRoot, pagesDir: 'src/pages' });
    plugin.configResolved?.({ root: entryRoot, command: 'serve' });
    const context = { addWatchFile() {} };
    const loaded = await plugin.load?.call(context, await plugin.resolveId?.call(context, 'virtual:vx-browser-app'), {});
    return typeof loaded === 'string' ? loaded : loaded?.code ?? '';
  })();
  assert.equal(withoutDevtools.includes('@vx-foundation/devtools'), false, 'A project without DevTools must not load them.');
  mkdirSync(join(entryRoot, 'node_modules/@vx-foundation/devtools'), { recursive: true });
  writeFileSync(join(entryRoot, 'node_modules/@vx-foundation/devtools/package.json'), '{"name":"@vx-foundation/devtools"}\n');
  const loadBrowserEntry = async (command) => {
    const plugin = vitePluginVX({ root: entryRoot, pagesDir: 'src/pages' });
    plugin.configResolved?.({ root: entryRoot, command });
    const context = { addWatchFile() {} };
    const id = await plugin.resolveId?.call(context, 'virtual:vx-browser-app');
    const loaded = await plugin.load?.call(context, id, {});
    return typeof loaded === 'string' ? loaded : loaded?.code ?? '';
  };
  const developmentEntry = await loadBrowserEntry('serve');
  const productionEntry = await loadBrowserEntry('build');
  assert.match(developmentEntry, /@vx-foundation\/devtools/);
  assert.match(developmentEntry, /vx:devtools-event/);
  assert.match(developmentEntry, /hydration\.startup/);
  for (const marker of ['@vx-foundation/devtools', 'vx-devtools', 'devtoolsBridge', 'hydration.startup', 'vx:devtools-event']) {
    assert.equal(productionEntry.includes(marker), false, `Production browser entry leaked DevTools marker '${marker}'.`);
  }
} finally {
  rmSync(entryRoot, { recursive: true, force: true });
}

const source = `#script\nstate count:Int=0\nderive doubled:Int=count*2\naction increment(){\ncount++\n}\n#end script\n#view\nView{\nText(count)\n}\n#end view\n`;
const service = new VXLanguageService();
service.open('file:///Counter.vx', source, 1);
assert.ok(service.semanticTokens('file:///Counter.vx').length > 0);
assert.ok(service.inlayHints('file:///Counter.vx').length > 0);
assert.ok(service.workspaceSymbols('count').some((entry) => entry.symbol.name === 'count'));
const offset = source.indexOf('count++');
assert.equal(service.definition('file:///Counter.vx', offset)?.name, 'count');
console.log('Phase 18 runtime verification passed.');
