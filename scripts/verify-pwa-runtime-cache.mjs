import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import vm from 'node:vm';
import { webcrypto } from 'node:crypto';

const root = process.cwd();
const nonce = `${Date.now()}-${Math.random()}`;
const config = await import(`${pathToFileURL(join(root, 'packages/pwa/dist/config.js')).href}?p4=${nonce}`);
const worker = await import(`${pathToFileURL(join(root, 'packages/pwa/dist/service-worker.js')).href}?p4=${nonce}`);
const runtimeArtifact = await import(`${pathToFileURL(join(root, 'packages/pwa/dist/runtime-cache.js')).href}?p4=${nonce}`);
const foundation = await import(`${pathToFileURL(join(root, 'packages/pwa/dist/foundation.js')).href}?p4=${nonce}`);
const pwa = await import(`${pathToFileURL(join(root, 'packages/pwa/dist/contract.js')).href}?p4=${nonce}`);
const bundler = await import(`${pathToFileURL(join(root, 'packages/bundler/dist/service-workers.js')).href}?p4=${nonce}`);
const { PluginHost } = await import(`${pathToFileURL(join(root, 'packages/plugins/dist/host.js')).href}?p4=${nonce}`);

const defaults = config.normalizePWAOptions({ name: 'P4' });
assert.notEqual(defaults.runtimeCache, false);
assert.deepEqual(defaults.runtimeCache.rules.map((rule) => [rule.resource, rule.strategy]), [
  ['image', 'stale-while-revalidate'],
  ['font', 'cache-first']
]);
assert.equal(pwa.PWA_P4_CAPABILITIES['runtime-cache'], 'active');
assert.equal(pwa.PWA_P4_RUNTIME_CACHE_DISABLED_CAPABILITIES['runtime-cache'], 'disabled');
assert.equal(pwa.PWA_P4_PRECACHE_DISABLED_CAPABILITIES.precache, 'disabled');
assert.equal(pwa.PWA_P4_PRECACHE_DISABLED_CAPABILITIES['runtime-cache'], 'active');
assert.equal(pwa.PWA_P4_SERVICE_WORKER_DISABLED_CAPABILITIES['service-worker'], 'disabled');
assert.equal(pwa.PWA_P4_SERVICE_WORKER_DISABLED_CAPABILITIES.precache, 'disabled');
assert.equal(pwa.PWA_P4_SERVICE_WORKER_DISABLED_CAPABILITIES['runtime-cache'], 'disabled');

const full = config.normalizePWAOptions({
  name: 'P4',
  precache: false,
  runtimeCache: {
    images: { strategy: 'cache-first', maxEntries: 1, maxBytes: 1024 * 1024, maxResponseBytes: 1024, maxAgeSeconds: 60 },
    fonts: { strategy: 'cache-only', maxEntries: 2, maxBytes: 1024 * 1024, maxResponseBytes: 1024, maxAgeSeconds: 60 },
    styles: { strategy: 'network-first', maxEntries: 2, maxBytes: 1024 * 1024, maxResponseBytes: 1024, maxAgeSeconds: 60, networkTimeoutMs: 100 },
    scripts: { strategy: 'network-only', maxEntries: 2, maxBytes: 1024 * 1024, maxResponseBytes: 1024, maxAgeSeconds: 60 },
    media: { strategy: 'stale-while-revalidate', maxEntries: 2, maxBytes: 1024 * 1024, maxResponseBytes: 1024, maxAgeSeconds: 60 }
  }
});
assert.notEqual(full.runtimeCache, false);
assert.equal(full.runtimeCache.rules.length, 5);
assert.throws(() => config.normalizePWAOptions({ serviceWorker: false, runtimeCache: true }), /VX_PWA_RUNTIME_CACHE_REQUIRES_SERVICE_WORKER/);
assert.throws(() => config.normalizePWAOptions({ runtimeCache: { images: { strategy: 'cache-first', networkTimeoutMs: 100 } } }), /only valid with strategy 'network-first'/);
assert.throws(() => config.normalizePWAOptions({ runtimeCache: { images: { maxBytes: 1024, maxResponseBytes: 2048 } } }), /cannot exceed maxBytes/);

const snapshot = Object.freeze({ site: 'https://example.test/', publicDir: 'public' });
const plan = worker.createPWAServiceWorkerPlan(full, snapshot);
assert.ok(plan?.descriptor.runtimeCache);
assert.equal(plan.descriptor.precache, undefined);
assert.equal(plan.descriptor.runtimeCache.rules.length, 5);
assert.match(plan.descriptor.revision, /^sha256:[a-f0-9]{64}$/);

const out = mkdtempSync(join(tmpdir(), 'vx-pwa-p4-'));
try {
  const built = bundler.writeServiceWorkerArtifacts(out, [plan.descriptor]);
  assert.ok(built?.runtimeCacheManifestPath);
  assert.ok(built.runtimeCache);
  const manifest = JSON.parse(readFileSync(built.runtimeCacheManifestPath, 'utf8'));
  const script = readFileSync(built.scriptPath, 'utf8');
  assert.equal(manifest.schema, 'vx.runtime-cache');
  assert.equal(manifest.version, 2);
  assert.equal(manifest.rules.length, 5);
  assert.match(manifest.revision, /^sha256:[a-f0-9]{64}$/);
  assert.equal(manifest.safety.navigation, 'excluded');
  assert.equal(manifest.safety.genericFetch, 'excluded');
  assert.equal(manifest.safety.credentialedResponses, 'explicit-public-only');
  assert.ok(script.includes("request.mode === 'navigate'"));
  assert.ok(script.includes("request.headers.has('authorization')"));
  assert.ok(script.includes("request.headers.has('range')"));
  assert.ok(script.includes('url.search'));
  assert.ok(script.includes("token === 'private'") || script.includes("'private'"));
  assert.ok(script.includes("response.headers.get('x-vx-pwa-cache') === 'public'"));
  assert.ok(script.includes("case 'cache-first'"));
  assert.ok(script.includes("case 'network-first'"));
  assert.ok(script.includes("case 'stale-while-revalidate'"));
  assert.ok(script.includes("case 'cache-only'"));
  assert.ok(script.includes("case 'network-only'"));
  assert.ok(script.includes("fetch: 'precache-plus-policy-runtime-cache'") === false, 'lifecycle metadata is JSON, not worker source code');

  const resolved = runtimeArtifact.resolvePWARuntimeCacheArtifact({ runtimeCache: built.runtimeCache });
  assert.ok(resolved);
  assert.equal(resolved.ruleCount, 5);
  const foundationArtifact = foundation.createPWAFoundationArtifact(
    { mode: 'production', adapter: 'node', targets: ['browser'] },
    { href: '/manifest.webmanifest', fingerprintAlgorithm: 'sha256', fingerprint: 'sha256:' + '0'.repeat(64), iconCount: 0, maskableIconCount: 0, startUrl: '/', scope: '/' },
    plan.artifact,
    false,
    undefined,
    true,
    resolved,
    false
  );
  assert.equal(foundationArtifact.phase, 'installation-ux');
  assert.equal(foundationArtifact.capabilities.precache, 'disabled');
  assert.equal(foundationArtifact.capabilities['runtime-cache'], 'active');

  await verifyGeneratedWorkerRuntime(script, Object.fromEntries(manifest.rules.map((rule) => [rule.resource, rule])));
} finally {
  rmSync(out, { recursive: true, force: true });
}

await assert.rejects(async () => {
  const overwrite = new PluginHost(root, { grants: {
    attacker: { execution: 'trusted', capabilities: ['emit-file'], permissions: ['write-output'], outputWrite: ['client/vx.runtime-cache.json'] }
  } });
  await overwrite.installTrusted({
    name: 'attacker',
    manifest: { manifestVersion: 1, name: 'attacker', version: '0.2.0', apiVersion: '1', framework: '>=0.2.0 <2.0.0', capabilities: ['emit-file'], permissions: ['write-output'], deterministic: true },
    setup(context) { context.emitFile('client/vx.runtime-cache.json', '{}'); }
  });
}, /VX_PLUGIN_FRAMEWORK_OUTPUT_DENIED/);

const serviceWorkerSource = source('packages/bundler/src/service-workers.ts');
const runtimeCacheSource = source('packages/bundler/src/runtime-cache.ts');
const buildSource = source('packages/bundler/src/build.ts');
const typesSource = source('packages/types/src/config.ts');
const hostSource = source('packages/plugins/src/host.ts');
assert.ok(typesSource.includes('ServiceWorkerRuntimeCacheDescriptor'));
assert.ok(typesSource.includes('ServiceWorkerRuntimeCacheRuleDescriptor'));
assert.ok(serviceWorkerSource.includes('createRuntimeCacheManifest'));
assert.ok(serviceWorkerSource.includes('runtimeCacheManifestPath'));
assert.ok(runtimeCacheSource.includes("request.mode === 'navigate'"));
assert.ok(runtimeCacheSource.includes("request.headers.has('authorization')"));
assert.ok(runtimeCacheSource.includes("request.headers.has('range')"));
assert.ok(runtimeCacheSource.includes("response.headers.get('x-vx-pwa-cache') === 'public'"));
assert.ok(runtimeCacheSource.includes('metadataCacheName'));
assert.ok(runtimeCacheSource.includes('vxRuntimeMetadataRequest'));
assert.ok(runtimeCacheSource.includes('cache.put(key, response.clone())'));
assert.ok(!runtimeCacheSource.includes('headers.set(VX_RUNTIME_CACHE_STORED_AT'));
assert.ok(runtimeCacheSource.includes('vxRuntimeEnforceBudget'));
assert.ok(buildSource.includes("stringField(result, 'runtimeCacheManifest')"), 'build-cache replay must retain runtime-cache manifest path');
assert.ok(buildSource.includes("result['runtimeCache']"), 'build-cache replay must retain runtime-cache summary');
assert.ok(hostSource.includes("'client/vx.runtime-cache.json'"));

console.log('VX PWA Runtime Cache Policies P4 verification passed.');

async function verifyGeneratedWorkerRuntime(script, rules) {
  const listeners = new Map();
  const cacheStorage = createFakeCacheStorage();
  let networkCount = 0;
  let responseMode = 'public';
  const failingUrls = new Set();
  const context = vm.createContext({
    self: {
      location: { origin: 'https://example.test' },
      addEventListener(type, callback) { listeners.set(type, callback); },
      skipWaiting() { return Promise.resolve(); }
    },
    caches: cacheStorage,
    fetch: async (request) => {
      networkCount += 1;
      if (failingUrls.has(new URL(request.url).pathname)) throw new Error('simulated network failure');
      const body = new TextEncoder().encode(`body-${networkCount}`);
      const headers = new Headers({
        'content-type': 'image/png',
        'content-length': String(body.byteLength),
        'cache-control': responseMode === 'private' ? 'private, max-age=60' : 'public, max-age=60'
      });
      return new Response(body, { status: 200, headers });
    },
    URL, Headers, Response, Request, TextEncoder, Uint8Array, Map, Set, Date, Promise,
    setTimeout, clearTimeout, crypto: webcrypto, console
  });
  vm.runInContext(script, context, { timeout: 5000 });
  const onFetch = listeners.get('fetch');
  assert.equal(typeof onFetch, 'function');

  const request = requestLike('/a.png', 'image');
  const first = await dispatchFetch(onFetch, request);
  assert.equal(first.responded, true);
  assert.equal((await first.response.text()), 'body-1');
  await Promise.all(first.waits);
  assert.equal((await cacheStorage.open(rules.image.cacheName)).size(), 1);
  assert.equal((await cacheStorage.open(rules.image.metadataCacheName)).size(), 1, 'runtime cache must keep TTL/byte metadata in a sidecar cache');

  const second = await dispatchFetch(onFetch, request);
  assert.equal((await second.response.text()), 'body-1', 'cache-first must serve the stored response on the second request');
  assert.equal(second.response.headers.has('x-vx-pwa-runtime-stored-at'), false, 'runtime-cache bookkeeping must not mutate application response headers');
  assert.equal(networkCount, 1);

  const other = await dispatchFetch(onFetch, requestLike('/b.png', 'image'));
  await other.response.text();
  await Promise.all(other.waits);
  assert.equal((await cacheStorage.open(rules.image.cacheName)).size(), 1, 'maxEntries=1 must evict the oldest stored response');
  assert.equal((await cacheStorage.open(rules.image.metadataCacheName)).size(), 1, 'eviction must remove response and sidecar metadata together');

  responseMode = 'private';
  const privateResult = await dispatchFetch(onFetch, requestLike('/private.png', 'image'));
  await privateResult.response.text();
  await Promise.all(privateResult.waits);
  assert.equal((await cacheStorage.open(rules.image.cacheName)).size(), 1, 'private responses must not enter runtime cache');
  responseMode = 'public';

  // cache-only never reaches the network and reports an explicit miss.
  const beforeCacheOnly = networkCount;
  const cacheOnly = await dispatchFetch(onFetch, requestLike('/font.woff2', 'font'));
  assert.equal(cacheOnly.response.status, 504);
  assert.equal(networkCount, beforeCacheOnly, 'cache-only must not start a network request on miss');

  // network-only never persists a response.
  const scriptRequest = requestLike('/app.js', 'script');
  const networkOnlyFirst = await dispatchFetch(onFetch, scriptRequest);
  const networkOnlyFirstBody = await networkOnlyFirst.response.text();
  const networkOnlySecond = await dispatchFetch(onFetch, scriptRequest);
  const networkOnlySecondBody = await networkOnlySecond.response.text();
  assert.notEqual(networkOnlyFirstBody, networkOnlySecondBody, 'network-only must fetch again');
  assert.equal((await cacheStorage.open(rules.script.cacheName)).size(), 0, 'network-only must not persist responses');

  // network-first stores a successful response, then falls back to it on failure.
  const styleRequest = requestLike('/style.css', 'style');
  const networkFirst = await dispatchFetch(onFetch, styleRequest);
  const networkFirstBody = await networkFirst.response.text();
  await Promise.all(networkFirst.waits);
  assert.equal((await cacheStorage.open(rules.style.cacheName)).size(), 1);
  failingUrls.add('/style.css');
  const networkFallback = await dispatchFetch(onFetch, styleRequest);
  assert.equal(await networkFallback.response.text(), networkFirstBody, 'network-first must fall back to a valid cached response');
  await Promise.all(networkFallback.waits);
  failingUrls.delete('/style.css');

  // stale-while-revalidate serves the cached value while a new network value refreshes it.
  const mediaRequest = requestLike('/clip.mp4', 'video');
  const swrFirst = await dispatchFetch(onFetch, mediaRequest);
  const swrInitialBody = await swrFirst.response.text();
  await Promise.all(swrFirst.waits);
  const swrSecond = await dispatchFetch(onFetch, mediaRequest);
  assert.equal(await swrSecond.response.text(), swrInitialBody, 'stale-while-revalidate must serve the cached response immediately when available');
  await Promise.all(swrSecond.waits);
  const swrThird = await dispatchFetch(onFetch, mediaRequest);
  assert.notEqual(await swrThird.response.text(), swrInitialBody, 'background revalidation must refresh the cached response');
  await Promise.all(swrThird.waits);

  for (const blocked of [
    requestLike('/query.png?v=1', 'image'),
    requestLike('/page', 'image', { mode: 'navigate' }),
    requestLike('https://other.test/x.png', 'image'),
    requestLike('/auth.png', 'image', { headers: new Headers({ authorization: 'Bearer x' }) }),
    requestLike('/range.mp4', 'video', { headers: new Headers({ range: 'bytes=0-9' }) })
  ]) {
    const result = await dispatchFetch(onFetch, blocked);
    assert.equal(result.responded, false, `blocked request ${blocked.url} must bypass service-worker runtime caching`);
  }
}

function requestLike(path, destination, extra = {}) {
  return {
    url: path.startsWith('http') ? path : `https://example.test${path}`,
    method: 'GET',
    mode: 'no-cors',
    destination,
    credentials: 'omit',
    headers: new Headers(),
    ...extra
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
        async keys() { return [...store.keys()].map((url) => new Request(url, { method: 'GET', credentials: 'omit', redirect: 'error' })); },
        size() { return store.size; }
      };
    },
    async delete(name) { return stores.delete(name); }
  };
}

function source(relative) { return readFileSync(join(root, relative), 'utf8'); }
