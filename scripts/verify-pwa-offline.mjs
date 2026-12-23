import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import vm from 'node:vm';
import { webcrypto } from 'node:crypto';

const root = process.cwd();
const nonce = `${Date.now()}-${Math.random()}`;
const config = await import(`${pathToFileURL(join(root, 'packages/pwa/dist/config.js')).href}?p5=${nonce}`);
const worker = await import(`${pathToFileURL(join(root, 'packages/pwa/dist/service-worker.js')).href}?p5=${nonce}`);
const offlineArtifact = await import(`${pathToFileURL(join(root, 'packages/pwa/dist/offline.js')).href}?p5=${nonce}`);
const foundation = await import(`${pathToFileURL(join(root, 'packages/pwa/dist/foundation.js')).href}?p5=${nonce}`);
const pwa = await import(`${pathToFileURL(join(root, 'packages/pwa/dist/contract.js')).href}?p5=${nonce}`);
const bundler = await import(`${pathToFileURL(join(root, 'packages/bundler/dist/service-workers.js')).href}?p5=${nonce}`);
const { PluginHost } = await import(`${pathToFileURL(join(root, 'packages/plugins/dist/host.js')).href}?p5=${nonce}`);

const defaults = config.normalizePWAOptions({ name: 'P5' });
assert.equal(defaults.offline, false, 'offline navigation must remain explicit/opt-in');
assert.equal(pwa.PWA_P5_CAPABILITIES.offline, 'active');
assert.equal(pwa.PWA_P5_OFFLINE_DISABLED_CAPABILITIES.offline, 'disabled');
assert.throws(() => config.normalizePWAOptions({ serviceWorker: false, offline: { fallback: '/offline' } }), /VX_PWA_OFFLINE_REQUIRES_SERVICE_WORKER/);
assert.throws(() => config.normalizePWAOptions({ offline: { fallback: '/offline?x=1' } }), /exact same-origin/);
assert.throws(() => config.normalizePWAOptions({ offline: { fallback: '/offline', documents: { maxBytes: 1024, maxDocumentBytes: 2048 } } }), /cannot exceed/);

const resolved = config.normalizePWAOptions({
  name: 'P5',
  precache: false,
  runtimeCache: false,
  offline: {
    fallback: '/offline',
    networkTimeoutMs: 250,
    documents: { maxEntries: 2, maxBytes: 4096, maxDocumentBytes: 2048, maxAgeSeconds: 60 }
  }
});
assert.notEqual(resolved.offline, false);
assert.equal(resolved.offline.strategy, 'network-first');

const snapshot = Object.freeze({ site: 'https://example.test/', publicDir: 'public' });
const plan = worker.createPWAServiceWorkerPlan(resolved, snapshot);
assert.ok(plan?.descriptor.offline);
assert.equal(plan.descriptor.offline.fallback, '/offline');
assert.match(plan.descriptor.revision, /^sha256:[a-f0-9]{64}$/);
assert.throws(() => worker.createPWAServiceWorkerPlan(config.normalizePWAOptions({ name: 'P5', scope: '/app/', startUrl: '/app/', offline: { fallback: '/offline' } }), snapshot), /VX_PWA_OFFLINE_FALLBACK_OUTSIDE_SCOPE/);

const graph = Object.freeze({ routes: Object.freeze([
  Object.freeze({ id: 'offline', path: '/offline', parameters: Object.freeze([]), pagePath: 'src/pages/offline.vx', policy: Object.freeze({ cache: Object.freeze({ scope: 'public' }) }) }),
  Object.freeze({ id: 'docs', path: '/docs', parameters: Object.freeze([]), pagePath: 'src/pages/docs.vx', policy: Object.freeze({ cache: Object.freeze({ scope: 'public' }) }) })
]) });

for (const [badGraph, pattern] of [
  [{ routes: [] }, /FALLBACK_ROUTE_NOT_FOUND/],
  [{ routes: [{ id: 'offline', path: '/offline', parameters: [{ name: 'x' }], pagePath: 'x.vx', policy: { cache: { scope: 'public' } } }] }, /DYNAMIC_ROUTE_DENIED/],
  [{ routes: [{ id: 'offline', path: '/offline', parameters: [], pagePath: 'x.vx', policy: { cache: { scope: 'private' } } }] }, /PRIVATE_ROUTE_DENIED/],
  [{ routes: [{ id: 'offline', path: '/offline', parameters: [], pagePath: 'x.vx', policy: { cache: { scope: 'public' }, redirect: { to: '/' } } }] }, /REDIRECT_DENIED/]
]) {
  assert.throws(() => bundler.writeServiceWorkerArtifacts(mkdtempSync(join(tmpdir(), 'vx-pwa-p5-bad-')), [plan.descriptor], undefined, badGraph), pattern);
}

const out = mkdtempSync(join(tmpdir(), 'vx-pwa-p5-'));
try {
  const built = bundler.writeServiceWorkerArtifacts(out, [plan.descriptor], undefined, graph);
  assert.ok(built?.offlineManifestPath);
  assert.ok(built.offline);
  const manifest = JSON.parse(readFileSync(built.offlineManifestPath, 'utf8'));
  const serviceWorkerManifest = JSON.parse(readFileSync(built.manifestPath, 'utf8'));
  const script = readFileSync(built.scriptPath, 'utf8');
  assert.equal(manifest.schema, 'vx.offline');
  assert.equal(manifest.version, 2);
  assert.equal(manifest.fallback, '/offline');
  assert.equal(manifest.fallbackRoute.id, 'offline');
  assert.equal(manifest.strategy, 'network-first');
  assert.equal(manifest.safety.navigationOnly, true);
  assert.equal(manifest.safety.mutationReplay, 'not-supported');
  assert.equal(serviceWorkerManifest.offline.manifest, '/vx.offline.json');
  assert.ok(script.includes('vxOfflineInstall'));
  assert.ok(script.includes('vxOfflineShouldHandle'));
  assert.ok(script.includes("request.mode !== 'navigate'"));
  assert.ok(script.includes("credentials: 'omit'"));
  assert.ok(script.includes("response.headers.get('x-vx-pwa-cache') === 'public'"));
  assert.ok(script.includes('vx:pwa') === false, 'worker messages use structured vxPwa payloads; DOM CustomEvents remain client-owned');

  const artifact = offlineArtifact.resolvePWAOfflineArtifact({ offline: built.offline });
  assert.ok(artifact);
  assert.equal(artifact.fallback, '/offline');
  const foundationArtifact = foundation.createPWAFoundationArtifact(
    { mode: 'production', adapter: 'node', targets: ['browser'] },
    { href: '/manifest.webmanifest', fingerprintAlgorithm: 'sha256', fingerprint: 'sha256:' + '0'.repeat(64), iconCount: 0, maskableIconCount: 0, startUrl: '/', scope: '/' },
    plan.artifact,
    false,
    undefined,
    true,
    undefined,
    true,
    artifact,
    false
  );
  assert.equal(foundationArtifact.phase, 'installation-ux');
  assert.equal(foundationArtifact.capabilities.offline, 'active');

  await verifyGeneratedWorkerOffline(script, manifest);
} finally {
  rmSync(out, { recursive: true, force: true });
}

await assert.rejects(async () => {
  const overwrite = new PluginHost(root, { grants: {
    attacker: { execution: 'trusted', capabilities: ['emit-file'], permissions: ['write-output'], outputWrite: ['client/vx.offline.json'] }
  } });
  await overwrite.installTrusted({
    name: 'attacker',
    manifest: { manifestVersion: 1, name: 'attacker', version: '0.2.0', apiVersion: '1', framework: '>=0.2.0 <2.0.0', capabilities: ['emit-file'], permissions: ['write-output'], deterministic: true },
    setup(context) { context.emitFile('client/vx.offline.json', '{}'); }
  });
}, /VX_PLUGIN_FRAMEWORK_OUTPUT_DENIED/);

const buildSource = source('packages/bundler/src/build.ts');
const swSource = `${source('packages/bundler/src/service-workers.ts')}\n${source('packages/bundler/src/service-worker-client.ts')}`;
const offlineSource = source('packages/bundler/src/offline.ts');
const typesSource = source('packages/types/src/config.ts');
const hostSource = source('packages/plugins/src/host.ts');
assert.ok(typesSource.includes('ServiceWorkerOfflineDescriptor'));
assert.ok(swSource.includes('createOfflineManifest'));
assert.ok(swSource.includes('offlineManifestPath'));
assert.ok(swSource.includes("'vx:pwa:navigation-state'"));
assert.ok(swSource.includes("'vx:pwa:network-state'"));
assert.ok(offlineSource.includes('fallbackCredentials'));
assert.ok(offlineSource.includes("mutationReplay: 'not-supported'"));
assert.ok(offlineSource.includes("request.mode !== 'navigate'"));
assert.ok(buildSource.includes("stringField(result, 'offlineManifest')"), 'build-cache replay must retain the offline manifest path');
assert.ok(buildSource.includes("result['offline']"), 'build-cache replay must retain the offline summary');
assert.ok(hostSource.includes("'client/vx.offline.json'"));

console.log('VX PWA Offline / Router P5 verification passed.');

async function verifyGeneratedWorkerOffline(script, manifest) {
  const listeners = new Map();
  const cacheStorage = createFakeCacheStorage();
  const failing = new Set();
  const privatePaths = new Set(['/private']);
  let networkCount = 0;
  const messages = [];
  const context = vm.createContext({
    self: {
      location: { origin: 'https://example.test' },
      addEventListener(type, callback) { listeners.set(type, callback); },
      skipWaiting() { return Promise.resolve(); },
      clients: { async matchAll() { return [{ postMessage(value) { messages.push(value); } }]; } }
    },
    caches: cacheStorage,
    fetch: async (request) => {
      networkCount += 1;
      const url = new URL(request.url);
      if (failing.has(url.pathname)) throw new Error('simulated offline');
      const isPrivate = privatePaths.has(url.pathname);
      const body = `<html><body>${url.pathname}-${networkCount}</body></html>`;
      return new Response(body, { status: 200, headers: {
        'content-type': 'text/html; charset=utf-8',
        'content-length': String(new TextEncoder().encode(body).byteLength),
        'cache-control': isPrivate ? 'private, max-age=60' : 'public, max-age=60',
        ...(isPrivate ? {} : { 'x-vx-pwa-cache': 'public' })
      } });
    },
    URL, Headers, Response, Request, TextEncoder, Uint8Array, Map, Set, Date, Promise, setTimeout, clearTimeout, crypto: webcrypto, console
  });
  vm.runInContext(script, context, { timeout: 5000 });
  const install = listeners.get('install');
  const fetchListener = listeners.get('fetch');
  assert.equal(typeof install, 'function');
  assert.equal(typeof fetchListener, 'function');

  const installWaits = [];
  install({ waitUntil(value) { installWaits.push(Promise.resolve(value)); } });
  await Promise.all(installWaits);
  const offlineCache = await cacheStorage.open(manifest.cacheName);
  assert.equal(offlineCache.size(), 1, 'install must persist the validated fallback route');

  const docs = navigationRequest('/docs');
  const online = await dispatchFetch(fetchListener, docs);
  assert.equal(online.responded, true);
  const onlineBody = await online.response.text();
  await Promise.all(online.waits);
  assert.ok(onlineBody.includes('/docs'));
  assert.equal(offlineCache.size(), 2, 'public navigation should be retained when document caching is enabled');

  failing.add('/docs');
  const cached = await dispatchFetch(fetchListener, docs);
  assert.equal(await cached.response.text(), onlineBody, 'offline exact navigation must reuse an eligible public cached document before fallback');
  await Promise.all(cached.waits);
  failing.delete('/docs');

  const privateRequest = navigationRequest('/private');
  const privateOnline = await dispatchFetch(fetchListener, privateRequest);
  await privateOnline.response.text();
  await Promise.all(privateOnline.waits);
  failing.add('/private');
  const privateOffline = await dispatchFetch(fetchListener, privateRequest);
  assert.ok((await privateOffline.response.text()).includes('/offline'), 'private navigation must fall back instead of being persisted');
  await Promise.all(privateOffline.waits);
  failing.delete('/private');

  failing.add('/missing');
  const fallback = await dispatchFetch(fetchListener, navigationRequest('/missing'));
  assert.ok((await fallback.response.text()).includes('/offline'));
  await Promise.all(fallback.waits);
  failing.delete('/missing');

  const query = await dispatchFetch(fetchListener, navigationRequest('/docs?preview=1'));
  await query.response.text();
  await Promise.all(query.waits);
  const keys = await offlineCache.keys();
  assert.equal(keys.some((key) => key.url.includes('preview=1')), false, 'query navigations must never be persisted as offline documents');

  const cross = await dispatchFetch(fetchListener, navigationRequest('https://other.test/page'));
  assert.equal(cross.responded, false, 'cross-origin navigations must bypass P5');
  assert.ok(messages.some((message) => message.type === 'navigation-state' && ['network','cached','fallback'].includes(message.state)));
}

function navigationRequest(path) {
  return {
    url: path.startsWith('http') ? path : `https://example.test${path}`,
    method: 'GET',
    mode: 'navigate',
    destination: 'document',
    credentials: 'include',
    headers: new Headers()
  };
}
async function dispatchFetch(listener, request) {
  let responsePromise;
  const waits = [];
  listener({ request, respondWith(value) { responsePromise = Promise.resolve(value); }, waitUntil(value) { waits.push(Promise.resolve(value)); } });
  if (!responsePromise) return { responded: false, waits };
  return { responded: true, response: await responsePromise, waits };
}
function createFakeCacheStorage() {
  const stores = new Map();
  return {
    async open(name) {
      if (!stores.has(name)) stores.set(name, new Map());
      const store = stores.get(name);
      return {
        async match(request) { const value = store.get(request.url); return value ? value.clone() : undefined; },
        async put(request, response) { store.set(request.url, response.clone()); },
        async delete(request) { return store.delete(request.url); },
        async keys() { return [...store.keys()].map((url) => ({ url })); },
        size() { return store.size; }
      };
    },
    async delete(name) { return stores.delete(name); }
  };
}
function source(relative) { return readFileSync(join(root, relative), 'utf8'); }
