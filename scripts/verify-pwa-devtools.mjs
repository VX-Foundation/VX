import assert from 'node:assert/strict';
import vm from 'node:vm';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const read = (path) => readFileSync(resolve(root, path), 'utf8');
const protocol = read('packages/devtools/src/protocol.ts');
const store = read('packages/devtools/src/store.ts');
const inspector = read('packages/devtools/src/pwa.ts');
const overlay = [
  'packages/devtools/src/overlay.ts',
  'packages/devtools/src/overlay-ui.ts',
  'packages/devtools/src/overlay-tabs-components.ts',
  'packages/devtools/src/overlay-tabs-data.ts',
  'packages/devtools/src/overlay-tabs-audit.ts'
].map(read).join('\n');
const devtoolsPackage = JSON.parse(read('packages/devtools/package.json'));
const bundlerHelper = read('packages/bundler/src/pwa-devtools.ts');
const serviceWorkers = read('packages/bundler/src/service-workers.ts');
const security = read('packages/bundler/src/pwa-security.ts');
const plugin = read('packages/bundler/src/plugin.ts');
const pluginEntryModules = read('packages/bundler/src/plugin-entry-modules.ts');
const docs = read('docs/devtools/pwa.md');

assert.ok(protocol.includes("'pwa'"), 'DevTools protocol must expose the pwa category.');
assert.ok(protocol.includes('pwa: readonly DevtoolsEvent[]'), 'DevtoolsSnapshot must retain PWA timeline observations.');
assert.ok(store.includes("event.category === 'pwa'") && store.includes('pwa: Object.freeze([...this.#pwa])'), 'DevtoolsStore must retain PWA snapshots as a bounded timeline.');
assert.ok(devtoolsPackage.exports?.['./pwa']?.types === './dist/pwa.d.ts', '@vx-foundation/devtools/pwa public entrypoint is missing.');

for (const api of ['connectPWAInspector','collectPWAInspectorSnapshot','PWAInspectorSnapshot','PWAInspectorResource','PWAInspectorCacheGroup','PWAInspectorDiagnostic']) {
  assert.ok(inspector.includes(api), `PWA inspector API '${api}' is missing.`);
  assert.ok(docs.includes(api), `PWA documentation is missing '${api}'.`);
}
assert.ok(inspector.includes('options.intervalMs ?? 2000'), 'PWA inspector default polling interval must remain 2000 ms.');
assert.ok(inspector.includes('Math.max(500, Math.min(30_000'), 'PWA inspector polling clamp must remain 500–30000 ms.');
for (const marker of ['/vx.service-worker.json','/vx.pwa-security.json','navigator.storage','devtools-inspect','Notification.permission']) assert.ok(inspector.includes(marker), `PWA inspector missing '${marker}' behavior.`);
assert.ok(!inspector.includes('requestPermission('), 'PWA inspector must never request Notifications permission.');
assert.ok(!inspector.includes('.update()'), 'PWA inspector must not call ServiceWorkerRegistration.update().');
assert.ok(!inspector.includes('.unsubscribe()') && !inspector.includes('.subscribe('), 'PWA inspector must not change Push subscriptions.');

assert.ok(overlay.includes("id: 'pwa'") && overlay.includes("case 'pwa'"), 'Integrated overlay is missing the PWA tab.');
for (const phrase of ['Service Worker','Manifest','Precache','Network','Update','Storage','Push','Notifications','Background','Why cached?','Cached because','Last update','Source']) {
  assert.ok(overlay.includes(phrase), `PWA overlay is missing '${phrase}'.`);
}

assert.ok((serviceWorkers.match(/message: \[[^\]]*'devtools-inspect'[^\]]*\]/g) ?? []).length >= 5, 'Every generated Service Worker lifecycle manifest must advertise devtools-inspect.');
assert.ok(serviceWorkers.includes("data.type === 'devtools-inspect'"), 'Generated Service Worker must handle devtools-inspect.');
assert.ok(serviceWorkers.includes('renderPWADevtoolsWorkerSource'), 'Service Worker generator must inject the PWA DevTools source.');
assert.ok(security.includes('VX_SECURITY_DIAGNOSTIC_LOG') && security.includes('VX_SECURITY_DIAGNOSTIC_LOG.length > 100'), 'P10 diagnostics must remain bounded for PWA DevTools.');
assert.ok(plugin.includes('connectPWAInspector(bridge)') || pluginEntryModules.includes('connectPWAInspector(bridge)'), 'vx dev must connect the PWA inspector to the integrated bridge.');

for (const forbidden of ['cache.put(', 'cache.delete(', 'registration.update(', 'requestPermission(', '.unsubscribe(', 'pushManager.subscribe(']) {
  assert.ok(!bundlerHelper.includes(forbidden), `Read-only PWA worker inspector contains forbidden mutation primitive '${forbidden}'.`);
}
assert.ok(bundlerHelper.includes('await caches.keys()'), 'PWA worker inspector must enumerate existing caches before opening them.');
assert.ok(bundlerHelper.includes('vxPWADevtoolsAllowsSource') && serviceWorkers.includes('vxPWADevtoolsAllowsSource(event.source)'), 'PWA worker inspector must reject callers outside the active Service Worker scope.');
assert.ok(bundlerHelper.includes('cacheNames.has('), 'PWA worker inspector must gate CacheStorage.open() on an existing cache name.');
for (const provenance of ['precache policy → critical','runtime cache policy → ','PWA navigation policy → ','VX Router route ']) assert.ok(bundlerHelper.includes(provenance), `Worker provenance is missing '${provenance}'.`);

// Parse the exact JavaScript template emitted by the helper. The helper intentionally
// contains no template interpolation so this validates the browser artifact grammar.
const match = bundlerHelper.match(/return `([\s\S]*)`;\s*\n}/);
assert.ok(match, 'Unable to extract generated PWA DevTools worker source.');
new vm.Script(match[1], { filename: 'vx-pwa-devtools-worker.js' });

const builtServiceWorkers = resolve(root, 'packages/bundler/dist/service-workers.js');
if (existsSync(builtServiceWorkers)) {
  const { writeServiceWorkerArtifacts } = await import(`${new URL(`file://${builtServiceWorkers}`).href}?p12=${Date.now()}`);
  const output = mkdtempSync(join(tmpdir(), 'vx-pwa-devtools-p12-'));
  try {
    const descriptor = { src: '/vx-service-worker.js', scope: '/', type: 'classic', updateViaCache: 'none', revision: `sha256:${'a'.repeat(64)}`, push: { mode: 'user-visible' }, notifications: { maxPushPayloadBytes: 16_384 }, background: { sync: { fallback: 'foreground' }, periodicSync: { fallback: 'foreground' } } };
    const artifacts = writeServiceWorkerArtifacts(output, [descriptor]);
    assert.ok(artifacts, 'Bundler did not emit the P12 Service Worker artifact.');
    const generated = readFileSync(artifacts.scriptPath, 'utf8');
    new vm.Script(generated, { filename: 'vx-service-worker-p8-p9-p10-p12.js' });
    const generatedManifest = JSON.parse(readFileSync(artifacts.manifestPath, 'utf8'));
    assert.ok(generatedManifest.lifecycle?.message?.includes('devtools-inspect'), 'Built Service Worker manifest is missing devtools-inspect.');
    assert.ok(generated.includes('vxPWADevtoolsAllowsSource(event.source)'), 'Built Service Worker is missing the P12 scope guard.');
  } finally { rmSync(output, { recursive: true, force: true }); }
}

for (const phrase of ['read-only','Why cached?','real metadata sidecars','Push endpoint','does not create','2000 ms','500–30000 ms']) assert.ok(docs.includes(phrase), `PWA DevTools documentation is missing '${phrase}'.`);

console.log('VX PWA DevTools P12 verification passed.');
