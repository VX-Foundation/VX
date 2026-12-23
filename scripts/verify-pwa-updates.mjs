import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import vm from 'node:vm';

const root = process.cwd();
const nonce = `${Date.now()}-${Math.random()}`;
const config = await import(`${pathToFileURL(join(root, 'packages/pwa/dist/config.js')).href}?p6=${nonce}`);
const worker = await import(`${pathToFileURL(join(root, 'packages/pwa/dist/service-worker.js')).href}?p6=${nonce}`);
const updateArtifact = await import(`${pathToFileURL(join(root, 'packages/pwa/dist/updates.js')).href}?p6=${nonce}`);
const foundation = await import(`${pathToFileURL(join(root, 'packages/pwa/dist/foundation.js')).href}?p6=${nonce}`);
const pwa = await import(`${pathToFileURL(join(root, 'packages/pwa/dist/contract.js')).href}?p6=${nonce}`);
const pwaClient = await import(`${pathToFileURL(join(root, 'packages/pwa/dist/client.js')).href}?p6=${nonce}`);
const bundler = await import(`${pathToFileURL(join(root, 'packages/bundler/dist/service-workers.js')).href}?p6=${nonce}`);
const { PluginHost } = await import(`${pathToFileURL(join(root, 'packages/plugins/dist/host.js')).href}?p6=${nonce}`);

const defaults = config.normalizePWAOptions({ name: 'P6', precache: false, runtimeCache: false, updates: true });
assert.notEqual(defaults.updates, false);
assert.equal(defaults.updates.strategy, 'prompt');
assert.equal(defaults.updates.coordinationTimeoutMs, 1500);
assert.equal(pwa.PWA_P6_CAPABILITIES.updates, 'active');
assert.throws(() => config.normalizePWAOptions({ serviceWorker: false, updates: true }), /VX_PWA_UPDATES_REQUIRES_SERVICE_WORKER/);
assert.throws(() => config.normalizePWAOptions({ updates: { strategy: 'unsafe-now' } }), /unsupported value/);
assert.throws(() => config.normalizePWAOptions({ updates: { coordinationTimeoutMs: 100 } }), /between 250 and 10000/);
for (const strategy of ['prompt', 'on-reload', 'automatic-safe', 'manual']) {
  const value = config.normalizePWAOptions({ updates: { strategy, coordinationTimeoutMs: 750 } });
  assert.equal(value.updates.strategy, strategy);
  assert.equal(value.updates.coordinationTimeoutMs, 750);
}

const resolved = config.normalizePWAOptions({ name: 'P6', precache: false, runtimeCache: false, offline: false, updates: { strategy: 'prompt', coordinationTimeoutMs: 300 } });
const snapshot = Object.freeze({ site: 'https://example.test/', publicDir: 'public' });
const plan = worker.createPWAServiceWorkerPlan(resolved, snapshot);
assert.ok(plan?.descriptor.updates);
assert.equal(plan.descriptor.updates.strategy, 'prompt');
assert.match(plan.descriptor.revision, /^sha256:[a-f0-9]{64}$/);

const out = mkdtempSync(join(tmpdir(), 'vx-pwa-p6-'));
try {
  const built = bundler.writeServiceWorkerArtifacts(out, [plan.descriptor]);
  assert.ok(built?.updatesManifestPath);
  assert.ok(built.updates);
  const manifest = JSON.parse(readFileSync(built.updatesManifestPath, 'utf8'));
  const serviceWorkerManifest = JSON.parse(readFileSync(built.manifestPath, 'utf8'));
  const script = readFileSync(built.scriptPath, 'utf8');
  assert.equal(manifest.schema, 'vx.updates');
  assert.equal(manifest.version, 1);
  assert.equal(manifest.strategy, 'prompt');
  assert.equal(manifest.activation, 'revision-gated');
  assert.equal(manifest.clientsClaim, false);
  assert.equal(manifest.cleanup.mode, 'coordinated-exact-registry');
  assert.equal(manifest.cleanup.unknownClients, 'defer');
  assert.equal(manifest.cleanup.unregisteredCaches, 'preserve');
  assert.equal(manifest.recovery.installFailure, 'previous-active-worker-retained');
  assert.ok(manifest.registryCacheName.startsWith('vx-update-registry-'));
  assert.deepEqual(manifest.currentCaches, []);
  assert.equal(serviceWorkerManifest.updates.manifest, '/vx.updates.json');
  assert.equal(serviceWorkerManifest.lifecycle.activate, 'register-current-revision');
  assert.equal(serviceWorkerManifest.lifecycle.staleCacheCleanup, 'coordinated-exact-registry');
  assert.equal(serviceWorkerManifest.lifecycle.clientsClaim, false);
  assert.ok(script.includes('vxUpdateRegisterCurrent'));
  assert.ok(script.includes('vxUpdateCoordinateCleanup'));
  assert.ok(script.includes('update-probe'));
  assert.ok(script.includes('client-revision'));
  assert.ok(!script.includes('clients.claim('));

  const artifact = updateArtifact.resolvePWAUpdateArtifact({ updates: built.updates });
  assert.ok(artifact);
  assert.equal(artifact.strategy, 'prompt');
  const foundationArtifact = foundation.createPWAFoundationArtifact(
    { mode: 'production', adapter: 'node', targets: ['browser'] },
    { href: '/manifest.webmanifest', fingerprintAlgorithm: 'sha256', fingerprint: 'sha256:' + '0'.repeat(64), iconCount: 0, maskableIconCount: 0, startUrl: '/', scope: '/' },
    plan.artifact,
    false,
    undefined,
    true,
    undefined,
    true,
    undefined,
    true,
    artifact,
    false
  );
  assert.equal(foundationArtifact.phase, 'installation-ux');
  assert.equal(foundationArtifact.capabilities.updates, 'active');

  await verifyWorkerCoordination(script, manifest, built.effectiveRevision);
} finally {
  rmSync(out, { recursive: true, force: true });
}

const registrationSource = bundler.serviceWorkerClientRegistrationSource([plan.descriptor]).join('\n');
for (const phrase of ['vx:pwa:update-state', 'vx:pwa:update-ready', 'vx:pwa:update-activating', 'vx:pwa:update-activated', 'vx:pwa:update-cleanup', 'vx:pwa:activate-update', 'vx:pwa:check-update', 'pagehide', 'automatic-safe', 'update-probe', 'client-revision']) assert.ok(registrationSource.includes(phrase), `registration bridge missing ${phrase}`);
assert.ok(!registrationSource.includes('clients.claim('));
assert.ok(registrationSource.includes("status.revision !== revision"), 'client activation must reject a stale/mismatched revision');

await assert.rejects(async () => {
  const overwrite = new PluginHost(root, { grants: {
    attacker: { execution: 'trusted', capabilities: ['emit-file'], permissions: ['write-output'], outputWrite: ['client/vx.updates.json'] }
  } });
  await overwrite.installTrusted({
    name: 'attacker',
    manifest: { manifestVersion: 1, name: 'attacker', version: '0.2.0', apiVersion: '1', framework: '>=0.2.0 <2.0.0', capabilities: ['emit-file'], permissions: ['write-output'], deterministic: true },
    setup(context) { context.emitFile('client/vx.updates.json', '{}'); }
  });
}, /VX_PLUGIN_FRAMEWORK_OUTPUT_DENIED/);

// Client API remains no-op outside a browser and validates revision input before dispatching.
assert.equal(pwaClient.checkPWAUpdate(), false);
assert.throws(() => pwaClient.activatePWAUpdate('bad'), /sha256 fingerprint/);

const buildSource = source('packages/bundler/src/build.ts');
const swSource = source('packages/bundler/src/service-workers.ts');
const updatesSource = source('packages/bundler/src/updates.ts');
const hostSource = source('packages/plugins/src/host.ts');
const typesSource = source('packages/types/src/config.ts');
assert.ok(typesSource.includes('ServiceWorkerUpdateDescriptor'));
assert.ok(swSource.includes('createUpdateManifest'));
assert.ok(swSource.includes('updatesManifestPath'));
assert.ok(swSource.includes('updatesRevision'));
assert.ok(updatesSource.includes("unknownClients: 'defer'"));
assert.ok(updatesSource.includes("unregisteredCaches: 'preserve'"));
assert.ok(updatesSource.includes('vxUpdateProbeClients'));
assert.ok(hostSource.includes("'client/vx.updates.json'"));
assert.ok(hostSource.includes('validateServiceWorkerUpdates'));
assert.ok(buildSource.includes("stringField(result, 'updatesManifest')"));
assert.ok(buildSource.includes("result['updates']"));
console.log('VX PWA Update Lifecycle P6 verification passed.');

async function verifyWorkerCoordination(script, manifest, currentRevision) {
  const listeners = new Map();
  const cacheStorage = createFakeCacheStorage();
  await (await cacheStorage.open('vx-stale-owned')).put('https://example.test/stale', new Response('old'));
  await (await cacheStorage.open('unrelated-app-cache')).put('https://example.test/data', new Response('keep'));
  const registry = await cacheStorage.open(manifest.registryCacheName);
  await registry.put(`https://example.test/__vx_pwa_update_registry__/${encodeURIComponent(manifest.registryCacheName)}`, new Response(JSON.stringify({
    schema: 'vx.update-registry', version: 1, scope: '/', revisions: [{ revision: 'sha256:' + '1'.repeat(64), caches: ['vx-stale-owned'], activatedAt: 1 }]
  }), { headers: { 'content-type': 'application/json' } }));

  let skipWaitingCalls = 0;
  const clientRevisions = new Map([['a', currentRevision], ['b', 'sha256:' + '2'.repeat(64)]]);
  const clients = ['a', 'b'].map((id) => ({
    id,
    url: `https://example.test/${id}`,
    postMessage(data) {
      if (data?.type === 'update-probe') queueMicrotask(() => listeners.get('message')?.({ data: { vxPwa: 1, type: 'client-revision', probeId: data.probeId, controllerRevision: clientRevisions.get(id) }, source: { id }, waitUntil() {}, ports: [] }));
    }
  }));
  const context = vm.createContext({
    self: {
      location: { origin: 'https://example.test' },
      addEventListener(type, callback) { listeners.set(type, callback); },
      skipWaiting() { skipWaitingCalls += 1; return Promise.resolve(); },
      clients: { async matchAll() { return clients; } }
    },
    caches: cacheStorage,
    fetch: async () => new Response('network'),
    URL, Request, Response, Headers, TextEncoder, Map, Set, Date, Promise, Math, setTimeout, clearTimeout, queueMicrotask, console, crypto: globalThis.crypto
  });
  vm.runInContext(script, context, { timeout: 5000 });
  const activate = listeners.get('activate');
  const message = listeners.get('message');
  assert.equal(typeof activate, 'function');
  assert.equal(typeof message, 'function');
  const activateWaits = [];
  activate({ waitUntil(value) { activateWaits.push(Promise.resolve(value)); } });
  await Promise.all(activateWaits);

  // Wrong revision cannot force activation.
  const wrong = [];
  message({ data: { vxPwa: 1, type: 'activate-update', revision: 'sha256:' + 'f'.repeat(64) }, ports: [], source: clients[0], waitUntil(value) { wrong.push(Promise.resolve(value)); } });
  await Promise.all(wrong);
  assert.equal(skipWaitingCalls, 0);
  const exact = [];
  message({ data: { vxPwa: 1, type: 'activate-update', revision: currentRevision }, ports: [], source: clients[0], waitUntil(value) { exact.push(Promise.resolve(value)); } });
  await Promise.all(exact);
  assert.equal(skipWaitingCalls, 1);

  // An old-revision client makes cleanup defer and preserves every stale cache.
  const deferred = [];
  message({ data: { vxPwa: 1, type: 'cleanup-request', revision: currentRevision }, ports: [], source: clients[0], waitUntil(value) { deferred.push(Promise.resolve(value)); } });
  await Promise.all(deferred);
  assert.equal(await cacheStorage.has('vx-stale-owned'), true);
  assert.equal(await cacheStorage.has('unrelated-app-cache'), true);

  // Once every in-scope client reports the current revision, only exact registry-owned stale caches are deleted.
  clientRevisions.set('b', currentRevision);
  const cleaned = [];
  message({ data: { vxPwa: 1, type: 'cleanup-request', revision: currentRevision }, ports: [], source: clients[0], waitUntil(value) { cleaned.push(Promise.resolve(value)); } });
  await Promise.all(cleaned);
  assert.equal(await cacheStorage.has('vx-stale-owned'), false);
  assert.equal(await cacheStorage.has('unrelated-app-cache'), true);
}

function createFakeCacheStorage() {
  const stores = new Map();
  const key = (request) => typeof request === 'string' ? request : request.url;
  return {
    async open(name) {
      if (!stores.has(name)) stores.set(name, new Map());
      const store = stores.get(name);
      return {
        async match(request) { const value = store.get(key(request)); return value ? value.clone() : undefined; },
        async put(request, response) { store.set(key(request), response.clone()); },
        async delete(request) { return store.delete(key(request)); },
        async keys() { return [...store.keys()].map((url) => new Request(url)); }
      };
    },
    async delete(name) { return stores.delete(name); },
    async keys() { return [...stores.keys()]; },
    async has(name) { return stores.has(name); }
  };
}
function source(path) { return readFileSync(join(root, path), 'utf8'); }
