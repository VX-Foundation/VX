import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import type { ServiceWorkerDescriptor, ServiceWorkerPrecacheDescriptor } from '@vx-foundation/types';
import { createRuntimeCacheManifest, renderRuntimeCacheWorkerSource, type ServiceWorkerRuntimeCacheManifest } from './runtime-cache.js';
import { createOfflineManifest, renderOfflineWorkerSource, type OfflineRouteGraphLike, type ServiceWorkerOfflineManifest } from './offline.js';
import { createUpdateManifest, renderUpdateWorkerSource, type ServiceWorkerUpdateManifest } from './updates.js';
import type { AssetKind, AssetManifest, AssetRecord } from './assets/types.js';
import { createServiceWorkerSecurityManifest, createServiceWorkerSecurityPolicy, renderSecurityWorkerSource, VX_PWA_SECURITY_MANIFEST, type ServiceWorkerSecurityManifest, type ServiceWorkerSecurityPolicy } from './pwa-security.js';
import { renderPWADevtoolsWorkerSource } from './pwa-devtools.js';

const VX_SERVICE_WORKER_MANIFEST = 'vx.service-worker.json';
const VX_PRECACHE_MANIFEST = 'vx.precache.json';
const VX_RUNTIME_CACHE_MANIFEST = 'vx.runtime-cache.json';
const VX_OFFLINE_MANIFEST = 'vx.offline.json';
const VX_UPDATES_MANIFEST = 'vx.updates.json';
const PRECACHE_CACHE_PREFIX = 'vx-precache-';
const PRECACHE_KINDS: ReadonlySet<AssetKind> = new Set(['script', 'css', 'font', 'image', 'icon', 'svg', 'video', 'audio', 'wasm']);

export interface ServiceWorkerPrecacheEntry {
  url: string;
  revision: string;
  bytes: number;
  kind: AssetKind;
  integrity?: string;
  critical: boolean;
  sourcePath: string;
}

export interface ServiceWorkerPrecacheManifest {
  schema: 'vx.precache';
  version: 1;
  strategy: 'critical';
  configurationRevision: string;
  revision: string;
  cacheName: string;
  budgets: Readonly<{ maxEntries: number; maxBytes: number; maxAssetBytes: number }>;
  entryCount: number;
  totalBytes: number;
  entries: readonly ServiceWorkerPrecacheEntry[];
  staleCacheCleanup: 'deferred-to-update-lifecycle';
}

export interface ServiceWorkerBuildArtifacts {
  scriptPath: string;
  manifestPath: string;
  scriptFingerprint: string;
  descriptor: ServiceWorkerDescriptor;
  effectiveRevision: string;
  precacheManifestPath?: string;
  precache?: ServiceWorkerPrecacheManifest;
  runtimeCacheManifestPath?: string;
  runtimeCache?: ServiceWorkerRuntimeCacheManifest;
  offlineManifestPath?: string;
  offline?: ServiceWorkerOfflineManifest;
  updatesManifestPath?: string;
  updates?: ServiceWorkerUpdateManifest;
  securityManifestPath?: string;
  security?: ServiceWorkerSecurityManifest;
}

export { serviceWorkerClientRegistrationSource } from './service-worker-client.js';
export { validateServiceWorkers } from './service-worker-validation.js';
import { validateServiceWorkers } from './service-worker-validation.js';

/** Emits framework-owned service-worker code from a declarative descriptor. Plugins never provide executable worker source. */
export function writeServiceWorkerArtifacts(
  clientDir: string,
  input: readonly ServiceWorkerDescriptor[],
  assetManifest?: AssetManifest,
  routeGraph?: OfflineRouteGraphLike
): ServiceWorkerBuildArtifacts | undefined {
  const workers = validateServiceWorkers(input);
  if (workers.length === 0) return undefined;
  const descriptor = workers[0]!;
  const precache = descriptor.precache ? createPrecacheManifest(clientDir, descriptor, descriptor.precache, assetManifest) : undefined;
  const runtimeCache = descriptor.runtimeCache ? createRuntimeCacheManifest(descriptor.runtimeCache, descriptor.scope, descriptor.revision) : undefined;
  const offline = descriptor.offline ? createOfflineManifest(descriptor.offline, routeGraph, descriptor.scope, descriptor.revision) : undefined;
  const currentCaches = Object.freeze([
    ...(precache ? [precache.cacheName] : []),
    ...(runtimeCache ? runtimeCache.rules.flatMap((rule) => [rule.cacheName, rule.metadataCacheName]) : []),
    ...(offline ? [offline.cacheName, offline.metadataCacheName] : [])
  ]);
  const updates = descriptor.updates ? createUpdateManifest(descriptor.updates, descriptor.scope, currentCaches) : undefined;
  const securityPolicy = createServiceWorkerSecurityPolicy(descriptor, precache, runtimeCache, offline, updates);
  const effectiveRevision = combineEffectiveRevisions(descriptor.revision, precache?.revision, runtimeCache?.revision, offline?.revision, updates?.revision);
  const script = renderFrameworkServiceWorker(descriptor, effectiveRevision, securityPolicy, precache, runtimeCache, offline, updates);
  const fingerprint = `sha256:${createHash('sha256').update(script).digest('hex')}`;
  const security = createServiceWorkerSecurityManifest(securityPolicy, descriptor.revision, effectiveRevision, fingerprint);
  const scriptPath = path.join(clientDir, descriptor.src.slice(1));
  const manifestPath = path.join(clientDir, VX_SERVICE_WORKER_MANIFEST);
  const precacheManifestPath = precache ? path.join(clientDir, VX_PRECACHE_MANIFEST) : undefined;
  const runtimeCacheManifestPath = runtimeCache ? path.join(clientDir, VX_RUNTIME_CACHE_MANIFEST) : undefined;
  const offlineManifestPath = offline ? path.join(clientDir, VX_OFFLINE_MANIFEST) : undefined;
  const updatesManifestPath = updates ? path.join(clientDir, VX_UPDATES_MANIFEST) : undefined;
  const securityManifestPath = path.join(clientDir, VX_PWA_SECURITY_MANIFEST);
  fs.mkdirSync(path.dirname(scriptPath), { recursive: true });
  if (precache && precacheManifestPath) fs.writeFileSync(precacheManifestPath, stableJson(precache), { mode: 0o644 });
  if (runtimeCache && runtimeCacheManifestPath) fs.writeFileSync(runtimeCacheManifestPath, stableJson(runtimeCache), { mode: 0o644 });
  if (offline && offlineManifestPath) fs.writeFileSync(offlineManifestPath, stableJson(offline), { mode: 0o644 });
  if (updates && updatesManifestPath) fs.writeFileSync(updatesManifestPath, stableJson(updates), { mode: 0o644 });
  fs.writeFileSync(securityManifestPath, stableJson(security), { mode: 0o644 });
  fs.writeFileSync(scriptPath, script, { mode: 0o644 });
  fs.writeFileSync(manifestPath, stableJson({
    schema: 'vx.service-worker',
    version: 1,
    descriptor,
    effectiveRevision,
    scriptFingerprintAlgorithm: 'sha256',
    scriptFingerprint: fingerprint,
    security: { manifest: `/${VX_PWA_SECURITY_MANIFEST}`, schemaVersion: security.version, scopeFingerprint: security.scopeFingerprint, maxManagedBytes: security.storage.maxManagedBytes, maxManagedCaches: security.storage.maxManagedCaches, privateResponses: security.privateResponses.default, vary: security.privateResponses.vary, cacheKey: security.cacheKey.normalization, purge: security.storage.purge, migration: security.storage.migration },
    ...(precache ? {
      precache: {
        manifest: `/${VX_PRECACHE_MANIFEST}`,
        revision: precache.revision,
        cacheName: precache.cacheName,
        entryCount: precache.entryCount,
        totalBytes: precache.totalBytes
      }
    } : {}),
    ...(runtimeCache ? {
      runtimeCache: {
        manifest: `/${VX_RUNTIME_CACHE_MANIFEST}`,
        revision: runtimeCache.revision,
        ruleCount: runtimeCache.rules.length,
        resources: runtimeCache.rules.map((rule) => rule.resource)
      }
    } : {}),
    ...(offline ? { offline: { manifest: `/${VX_OFFLINE_MANIFEST}`, revision: offline.revision, fallback: offline.fallback, documents: offline.documents !== false } } : {}),
    ...(updates ? { updates: { manifest: `/${VX_UPDATES_MANIFEST}`, revision: updates.revision, strategy: updates.strategy, coordinationTimeoutMs: updates.coordinationTimeoutMs, registryCacheName: updates.registryCacheName } } : {}),
    ...(descriptor.push ? { push: { mode: descriptor.push.mode, transport: 'application-server-owned', sendsPush: false } } : {}),
    ...(descriptor.notifications ? { notifications: { maxPushPayloadBytes: descriptor.notifications.maxPushPayloadBytes, permissionPrompt: 'application-explicit-only' } } : {}),
    ...(descriptor.background ? { background: { featureDetection: 'runtime-required', fallback: 'foreground-required', sync: descriptor.background.sync ? { enabled: true, fallback: descriptor.background.sync.fallback } : { enabled: false }, periodicSync: descriptor.background.periodicSync ? { enabled: true, fallback: descriptor.background.periodicSync.fallback, scheduling: 'browser-controlled' } : { enabled: false } } } : {}),
    lifecycle: updates ? {
      install: offline ? (precache ? 'verified-precache-plus-offline-fallback' : 'offline-fallback') : precache ? 'verified-precache' : 'passive',
      activate: 'register-current-revision',
      fetch: offline ? (runtimeCache ? 'offline-navigation-plus-precache-plus-policy-runtime-cache' : precache ? 'offline-navigation-plus-precache' : 'offline-navigation') : runtimeCache ? 'precache-plus-policy-runtime-cache' : precache ? 'precache-exact-network-fallback' : 'network-only',
      message: ['status', 'devtools-inspect', 'activate-update', 'client-revision', 'cleanup-request', 'navigation-state', 'purge-storage', 'render-invalidation'],
      skipWaiting: 'exact-revision-message-only',
      clientsClaim: false,
      push: descriptor.push ? ['push', 'pushsubscriptionchange'] : [],
      notifications: descriptor.notifications ? ['notificationclick', 'notificationclose'] : [],
      background: descriptor.background ? [...(descriptor.background.sync ? ['sync'] : []), ...(descriptor.background.periodicSync ? ['periodicsync'] : [])] : [],
      staleCacheCleanup: 'coordinated-exact-registry'
    } : offline ? {
      install: precache ? 'verified-precache-plus-offline-fallback' : 'offline-fallback',
      activate: 'passive',
      fetch: runtimeCache ? 'offline-navigation-plus-precache-plus-policy-runtime-cache' : precache ? 'offline-navigation-plus-precache' : 'offline-navigation',
      message: ['status', 'devtools-inspect', 'activate-update', 'navigation-state', 'purge-storage', 'render-invalidation'],
      skipWaiting: 'explicit-message-only',
      clientsClaim: false,
      push: descriptor.push ? ['push', 'pushsubscriptionchange'] : [],
      notifications: descriptor.notifications ? ['notificationclick', 'notificationclose'] : [],
      background: descriptor.background ? [...(descriptor.background.sync ? ['sync'] : []), ...(descriptor.background.periodicSync ? ['periodicsync'] : [])] : [],
      staleCacheCleanup: 'deferred-to-update-lifecycle'
    } : runtimeCache ? {
      install: precache ? 'verified-precache' : 'passive',
      activate: 'passive',
      fetch: 'precache-plus-policy-runtime-cache',
      message: ['status', 'devtools-inspect', 'activate-update', 'purge-storage', 'render-invalidation'],
      skipWaiting: 'explicit-message-only',
      clientsClaim: false,
      push: descriptor.push ? ['push', 'pushsubscriptionchange'] : [],
      notifications: descriptor.notifications ? ['notificationclick', 'notificationclose'] : [],
      background: descriptor.background ? [...(descriptor.background.sync ? ['sync'] : []), ...(descriptor.background.periodicSync ? ['periodicsync'] : [])] : [],
      staleCacheCleanup: 'deferred-to-update-lifecycle'
    } : precache ? {
      install: 'verified-precache',
      activate: 'passive',
      fetch: 'precache-exact-network-fallback',
      message: ['status', 'devtools-inspect', 'activate-update', 'purge-storage', 'render-invalidation'],
      skipWaiting: 'explicit-message-only',
      clientsClaim: false,
      push: descriptor.push ? ['push', 'pushsubscriptionchange'] : [],
      notifications: descriptor.notifications ? ['notificationclick', 'notificationclose'] : [],
      background: descriptor.background ? [...(descriptor.background.sync ? ['sync'] : []), ...(descriptor.background.periodicSync ? ['periodicsync'] : [])] : [],
      staleCacheCleanup: 'deferred-to-update-lifecycle'
    } : {
      install: 'passive',
      activate: 'passive',
      fetch: 'network-only',
      message: ['status', 'devtools-inspect', 'activate-update', 'purge-storage', 'render-invalidation'],
      skipWaiting: 'explicit-message-only',
      clientsClaim: false,
      push: descriptor.push ? ['push', 'pushsubscriptionchange'] : [],
      notifications: descriptor.notifications ? ['notificationclick', 'notificationclose'] : [],
      background: descriptor.background ? [...(descriptor.background.sync ? ['sync'] : []), ...(descriptor.background.periodicSync ? ['periodicsync'] : [])] : []
    }
  }), { mode: 0o644 });
  return Object.freeze({
    scriptPath,
    manifestPath,
    scriptFingerprint: fingerprint,
    descriptor,
    effectiveRevision,
    ...(precacheManifestPath ? { precacheManifestPath } : {}),
    ...(precache ? { precache } : {}),
    ...(runtimeCacheManifestPath ? { runtimeCacheManifestPath } : {}),
    ...(runtimeCache ? { runtimeCache } : {}),
    ...(offlineManifestPath ? { offlineManifestPath } : {}),
    ...(offline ? { offline } : {}),
    ...(updatesManifestPath ? { updatesManifestPath } : {}),
    ...(updates ? { updates } : {}),
    securityManifestPath,
    security
  });
}

function createPrecacheManifest(
  clientDir: string,
  descriptor: ServiceWorkerDescriptor,
  policy: ServiceWorkerPrecacheDescriptor,
  assetManifest: AssetManifest | undefined
): ServiceWorkerPrecacheManifest {
  if (!assetManifest) throw new Error('VX_PWA_PRECACHE_ASSET_GRAPH_REQUIRED: P3 requires the final browser Asset Manifest before the service worker is emitted.');
  const selected = new Map<string, AssetRecord>();
  for (const asset of assetManifest.assets) if (asset.critical) addPrecacheRecord(selected, preferredRecord(assetManifest, asset), 'critical');
  for (const requested of policy.additionalAssets) {
    const asset = resolveAdditionalAsset(assetManifest, requested);
    if (!asset) throw new Error(`VX_PWA_PRECACHE_ASSET_NOT_FOUND: Additional precache asset '${requested}' was not found in the final Asset Manifest.`);
    addPrecacheRecord(selected, asset, 'additional');
  }
  const records = [...selected.values()].sort((a, b) => a.publicPath.localeCompare(b.publicPath));
  if (records.length === 0) throw new Error('VX_PWA_PRECACHE_EMPTY: P3 could not resolve any critical or explicitly requested asset to precache.');
  if (records.length > policy.maxEntries) throw new Error(`VX_PWA_PRECACHE_ENTRY_BUDGET_EXCEEDED: ${records.length} entries exceed maxEntries=${policy.maxEntries}.`);

  let totalBytes = 0;
  const entries: ServiceWorkerPrecacheEntry[] = [];
  for (const record of records) {
    if (!PRECACHE_KINDS.has(record.kind)) throw new Error(`VX_PWA_PRECACHE_KIND_DENIED: Asset '${record.publicPath}' has unsupported precache kind '${record.kind}'.`);
    if (record.bytes > policy.maxAssetBytes) throw new Error(`VX_PWA_PRECACHE_ASSET_BUDGET_EXCEEDED: Asset '${record.publicPath}' (${record.bytes} bytes) exceeds maxAssetBytes=${policy.maxAssetBytes}.`);
    totalBytes += record.bytes;
    if (totalBytes > policy.maxBytes) throw new Error(`VX_PWA_PRECACHE_TOTAL_BUDGET_EXCEEDED: Precache total ${totalBytes} bytes exceeds maxBytes=${policy.maxBytes}.`);
    const filePath = outputFilePath(clientDir, record.publicPath);
    const stats = fs.lstatSync(filePath);
    if (stats.isSymbolicLink() || !stats.isFile()) throw new Error(`VX_PWA_PRECACHE_OUTPUT_INVALID: '${record.publicPath}' is not a regular build output.`);
    const bytes = fs.readFileSync(filePath);
    if (bytes.byteLength !== record.bytes) throw new Error(`VX_PWA_PRECACHE_ASSET_DRIFT: '${record.publicPath}' changed after Asset Manifest generation.`);
    entries.push(Object.freeze({
      url: record.publicPath,
      revision: `sha256:${createHash('sha256').update(bytes).digest('hex')}`,
      bytes: record.bytes,
      kind: record.kind,
      ...(record.integrity ? { integrity: record.integrity } : {}),
      critical: record.critical === true,
      sourcePath: record.sourcePath
    }));
  }
  const revisionSource = stableJsonValue({ configurationRevision: descriptor.revision, strategy: policy.strategy, entries });
  const revision = `sha256:${createHash('sha256').update(revisionSource).digest('hex')}`;
  return Object.freeze({
    schema: 'vx.precache',
    version: 1,
    strategy: 'critical',
    configurationRevision: descriptor.revision,
    revision,
    cacheName: `${PRECACHE_CACHE_PREFIX}${revision.slice('sha256:'.length, 'sha256:'.length + 32)}`,
    budgets: Object.freeze({ maxEntries: policy.maxEntries, maxBytes: policy.maxBytes, maxAssetBytes: policy.maxAssetBytes }),
    entryCount: entries.length,
    totalBytes,
    entries: Object.freeze(entries),
    staleCacheCleanup: 'deferred-to-update-lifecycle'
  });
}

function renderFrameworkServiceWorker(
  descriptor: ServiceWorkerDescriptor,
  effectiveRevision: string,
  securityPolicy: ServiceWorkerSecurityPolicy,
  precache?: ServiceWorkerPrecacheManifest,
  runtimeCache?: ServiceWorkerRuntimeCacheManifest,
  offline?: ServiceWorkerOfflineManifest,
  updates?: ServiceWorkerUpdateManifest
): string {
  const metadata = JSON.stringify({
    revision: effectiveRevision,
    configurationRevision: descriptor.revision,
    scope: descriptor.scope,
    ...(precache ? { precacheRevision: precache.revision, cacheName: precache.cacheName } : {}),
    ...(runtimeCache ? { runtimeCacheRevision: runtimeCache.revision } : {}),
    ...(offline ? { offlineRevision: offline.revision } : {}),
    ...(updates ? { updatesRevision: updates.revision, updateStrategy: updates.strategy } : {}),
    push: Boolean(descriptor.push),
    notifications: Boolean(descriptor.notifications),
    notificationMaxPushPayloadBytes: descriptor.notifications?.maxPushPayloadBytes ?? 0,
    background: { sync: Boolean(descriptor.background?.sync), periodicSync: Boolean(descriptor.background?.periodicSync) }
  });
  const securitySource = renderSecurityWorkerSource(securityPolicy);
  const devtoolsSource = renderPWADevtoolsWorkerSource();
  const precacheEntries = JSON.stringify(precache?.entries ?? []);
  const precacheSource = precache ? `
const VX_PRECACHE_ENTRIES = Object.freeze(${precacheEntries});
const VX_PRECACHE_URLS = new Set(VX_PRECACHE_ENTRIES.map((entry) => entry.url));
const VX_PRECACHE_BY_URL = new Map(VX_PRECACHE_ENTRIES.map((entry) => [entry.url, entry]));
const VX_PRECACHE_CACHE = ${JSON.stringify(precache.cacheName)};
const vxHex = (buffer) => Array.from(new Uint8Array(buffer), (byte) => byte.toString(16).padStart(2, '0')).join('');
const vxVerifyPrecacheResponse = async (entry, request, response) => {
  if (!response || !response.ok || response.type === 'opaque' || !vxSecurityResponseURLMatches(request, response)) throw new Error('VX PWA precache fetch failed security checks for ' + entry.url + '.');
  if (response.headers.get('set-cookie') !== null) { await vxSecurityDiagnostic('VX_PWA_SET_COOKIE_CACHE_DENIED', { url: request.url, resource: 'precache' }); throw new Error('VX PWA precache Set-Cookie response denied for ' + entry.url + '.'); }
  const cacheControl = (response.headers.get('cache-control') || '').toLowerCase();
  if (/(^|,) *(private|no-store)(?![a-z-])/.test(cacheControl)) { await vxSecurityDiagnostic('VX_PWA_PRIVATE_RESPONSE_CACHE_DENIED', { url: request.url, resource: 'precache', reason: 'cache-control' }); throw new Error('VX PWA precache private response denied for ' + entry.url + '.'); }
  const body = await response.clone().arrayBuffer();
  if (body.byteLength !== entry.bytes) throw new Error('VX PWA precache byte length mismatch for ' + entry.url + '.');
  const digest = await crypto.subtle.digest('SHA-256', body);
  if ('sha256:' + vxHex(digest) !== entry.revision) throw new Error('VX PWA precache integrity mismatch for ' + entry.url + '.');
};
const vxReadVerifiedPrecache = async (request) => {
  const url = new URL(request.url); const entry = !url.search ? VX_PRECACHE_BY_URL.get(url.pathname) : undefined;
  if (!entry) return undefined;
  const key = vxSecurityCacheKey(request); if (!key) { await vxSecurityDiagnostic('VX_PWA_CACHE_KEY_DENIED', { url: request.url, resource: 'precache' }); return undefined; }
  const cache = await caches.open(VX_PRECACHE_CACHE); const response = await cache.match(key); if (!response) return undefined;
  try { await vxVerifyPrecacheResponse(entry, key, response); return response; }
  catch { await cache.delete(key); await vxSecurityDiagnostic('VX_PWA_PERSISTED_DATA_INTEGRITY_FAILED', { url: request.url, resource: 'precache' }); return undefined; }
};
const vxInstallPrecache = async () => {
  await caches.delete(VX_PRECACHE_CACHE);
  const cache = await caches.open(VX_PRECACHE_CACHE);
  try {
    for (const entry of VX_PRECACHE_ENTRIES) {
      const target = new URL(entry.url, self.location.origin).href;
      const init = { cache: 'reload', credentials: 'omit', redirect: 'error' };
      if (entry.integrity) init.integrity = entry.integrity;
      const request = new Request(target, init); const key = vxSecurityCacheKey(request);
      if (!key) throw new Error('VX PWA precache cache key denied for ' + entry.url + '.');
      const response = await fetch(request);
      await vxVerifyPrecacheResponse(entry, request, response);
      await cache.put(key, response);
    }
  } catch (error) {
    await caches.delete(VX_PRECACHE_CACHE);
    throw error;
  }
};
` : '';
  const runtimeCacheSource = runtimeCache ? renderRuntimeCacheWorkerSource(runtimeCache) : '';
  const offlineSource = offline ? renderOfflineWorkerSource(offline) : '';
  const updateSource = updates ? renderUpdateWorkerSource(updates) : '';
  const p8Source = descriptor.push || descriptor.notifications ? `
const VX_P8_RAW_PUSH_MAX_BYTES = 65536;
const vxP8Broadcast = async (message) => {
  if (!self.clients || typeof self.clients.matchAll !== 'function') return;
  const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  for (const client of windows) if (client && typeof client.postMessage === 'function') client.postMessage({ vxPwa: 1, ...message });
};
const vxP8SafePath = (value) => typeof value === 'string' && value.startsWith('/') && !value.startsWith('//') && !value.includes(String.fromCharCode(92)) && !value.split('').some((char) => char.charCodeAt(0) <= 32 || char.charCodeAt(0) === 127 || char.charCodeAt(0) === 35) && !value.split('?', 1)[0].split('/').some((segment) => segment === '..');
const vxP8Text = (value, max) => typeof value === 'string' && value.trim().length > 0 && value.length <= max && !value.split('').some((char) => [0,10,13].includes(char.charCodeAt(0))) ? value.trim() : undefined;
const vxP8ReservedKey = (value) => value === '__proto__' || value === 'prototype' || value === 'constructor';
const vxP8SubscriptionHint = (value) => {
  if (!value || typeof value !== 'object') return null;
  const endpoint = typeof value.endpoint === 'string' && value.endpoint.startsWith('https://') && value.endpoint.length <= 8192 ? value.endpoint : null;
  const expirationTime = typeof value.expirationTime === 'number' && Number.isFinite(value.expirationTime) && value.expirationTime >= 0 ? value.expirationTime : null;
  return { endpoint, expirationTime };
};
const vxP8NotificationEnvelope = (text) => {
  if (!VX_PWA.notifications || typeof text !== 'string' || new TextEncoder().encode(text).byteLength > VX_PWA.notificationMaxPushPayloadBytes) return undefined;
  let value; try { value = JSON.parse(text); } catch { return undefined; }
  if (!value || value.schema !== 'vx.pwa.push-notification' || value.version !== 1 || !value.notification || typeof value.notification !== 'object') return undefined;
  const title = vxP8Text(value.notification.title, 256); if (!title) return undefined;
  const source = value.notification.options && typeof value.notification.options === 'object' && !Array.isArray(value.notification.options) ? value.notification.options : {};
  const allowed = new Set(['body','dir','lang','tag','image','icon','badge','navigate','data','timestamp','renotify','silent','requireInteraction','vibrate','actions']);
  if (Object.keys(source).some((key) => !allowed.has(key))) return undefined;
  const options = {};
  const body = source.body === undefined ? undefined : vxP8Text(source.body, 4096); if (source.body !== undefined && !body) return undefined; if (body) options.body = body;
  if (source.dir !== undefined) { if (!['auto','ltr','rtl'].includes(source.dir)) return undefined; options.dir = source.dir; }
  const lang = source.lang === undefined ? undefined : vxP8Text(source.lang, 128); if (source.lang !== undefined && !lang) return undefined; if (lang) options.lang = lang;
  const tag = source.tag === undefined ? undefined : vxP8Text(source.tag, 256); if (source.tag !== undefined && !tag) return undefined; if (tag) options.tag = tag;
  for (const key of ['image','icon','badge']) { if (source[key] !== undefined) { if (!vxP8SafePath(source[key])) return undefined; options[key] = source[key]; } }
  const navigate = source.navigate === undefined ? undefined : source.navigate; if (navigate !== undefined && !vxP8SafePath(navigate)) return undefined;
  if (source.timestamp !== undefined) { if (typeof source.timestamp !== 'number' || !Number.isFinite(source.timestamp) || source.timestamp < 0) return undefined; options.timestamp = source.timestamp; }
  for (const key of ['renotify','silent','requireInteraction']) { if (source[key] !== undefined) { if (typeof source[key] !== 'boolean') return undefined; options[key] = source[key]; } }
  if (options.silent === true && source.vibrate !== undefined) return undefined;
  if (options.renotify === true && !options.tag) return undefined;
  if (source.vibrate !== undefined) { if (!Array.isArray(source.vibrate) || source.vibrate.length > 32 || source.vibrate.some((item) => !Number.isSafeInteger(item) || item < 0 || item > 60000)) return undefined; options.vibrate = source.vibrate; }
  const actionNavigate = Object.create(null);
  if (source.actions !== undefined) {
    if (!Array.isArray(source.actions) || source.actions.length > 8) return undefined;
    const seen = new Set(); options.actions = [];
    for (const item of source.actions) {
      if (!item || typeof item !== 'object') return undefined;
      const action = vxP8Text(item.action, 128); const actionTitle = vxP8Text(item.title, 256);
      if (!action || !actionTitle || vxP8ReservedKey(action) || seen.has(action)) return undefined; seen.add(action);
      const output = { action, title: actionTitle };
      if (item.icon !== undefined) { if (!vxP8SafePath(item.icon)) return undefined; output.icon = item.icon; }
      if (item.navigate !== undefined) { if (!vxP8SafePath(item.navigate)) return undefined; actionNavigate[action] = item.navigate; }
      options.actions.push(output);
    }
  }
  options.data = { vxPwa: 1, navigate: navigate ?? null, actionNavigate, payload: source.data ?? null };
  return { title, options, navigate };
};
const vxP8NotificationNavigate = async (event) => {
  const data = event.notification && event.notification.data && typeof event.notification.data === 'object' ? event.notification.data : {};
  const actionMap = data.actionNavigate && typeof data.actionNavigate === 'object' ? data.actionNavigate : {};
  const target = event.action && vxP8SafePath(actionMap[event.action]) ? actionMap[event.action] : vxP8SafePath(data.navigate) ? data.navigate : undefined;
  if (event.notification && typeof event.notification.close === 'function') event.notification.close();
  await vxP8Broadcast({ type: 'notification-click', action: event.action || '', tag: event.notification?.tag || '', navigate: target });
  if (!target || !self.clients) return;
  const targetURL = new URL(target, self.location.origin).href;
  const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  for (const client of windows) {
    if (!client || typeof client.url !== 'string') continue;
    if (new URL(client.url).origin !== self.location.origin) continue;
    if (typeof client.navigate === 'function') await client.navigate(targetURL);
    if (typeof client.focus === 'function') await client.focus();
    return;
  }
  if (typeof self.clients.openWindow === 'function') await self.clients.openWindow(targetURL);
};
` : '';
  const p9Source = descriptor.background ? `
const VX_P9_SYNC_PREFIX = 'vx:pwa:bg:sync:';
const VX_P9_PERIODIC_PREFIX = 'vx:pwa:bg:periodic:';
const vxP9Broadcast = async (message) => {
  if (!self.clients || typeof self.clients.matchAll !== 'function') return;
  const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  for (const client of windows) if (client && typeof client.postMessage === 'function') client.postMessage({ vxPwa: 1, type: 'background-result', ...message });
};
const vxP9SafeId = (value) => typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$/.test(value) && !['__proto__','prototype','constructor'].includes(value);
const vxP9SafeEndpoint = (value) => typeof value === 'string' && value.length > 0 && value.length <= 1024 && /^[!-~]+$/.test(value) && value.startsWith('/') && !value.startsWith('//') && !value.includes(String.fromCharCode(92)) && !value.split('').some((char) => char.charCodeAt(0) <= 32 || char.charCodeAt(0) === 127 || char.charCodeAt(0) === 35) && !value.split('?', 1)[0].split('/').some((segment) => segment === '..');
const vxP9Base64urlDecode = (value) => {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]+$/.test(value)) return undefined;
  try {
    const normalized = value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - value.length % 4) % 4);
    const binary = atob(normalized);
    return /^[\x00-\x7F]*$/.test(binary) ? binary : undefined;
  } catch { return undefined; }
};
const vxP9DecodeTask = (tag, kind) => {
  const prefix = kind === 'sync' ? VX_P9_SYNC_PREFIX : VX_P9_PERIODIC_PREFIX;
  if (typeof tag !== 'string' || !tag.startsWith(prefix) || tag.length > 1024) return undefined;
  const decoded = vxP9Base64urlDecode(tag.slice(prefix.length)); if (!decoded) return undefined;
  let value; try { value = JSON.parse(decoded); } catch { return undefined; }
  if (!value || value.v !== 1 || !vxP9SafeId(value.id) || !vxP9SafeEndpoint(value.endpoint)) return undefined;
  return { id: value.id, endpoint: value.endpoint };
};
const vxP9RunTask = async (kind, tag) => {
  const task = vxP9DecodeTask(tag, kind); if (!task) return;
  let response;
  try {
    response = await fetch(task.endpoint, { method: 'POST', credentials: 'same-origin', cache: 'no-store', redirect: 'error', headers: { 'Accept': 'application/json', 'X-VX-PWA-Background': kind, 'X-VX-PWA-Task': task.id } });
  } catch (error) {
    await vxP9Broadcast({ kind, id: task.id, endpoint: task.endpoint, ok: false, status: null });
    throw error;
  }
  await vxP9Broadcast({ kind, id: task.id, endpoint: task.endpoint, ok: response.ok, status: response.status });
  if (!response.ok) throw new Error('VX PWA background task failed with HTTP ' + response.status + '.');
};
` : '';
  const installTasks = [precache ? 'vxInstallPrecache()' : '', offline ? 'vxOfflineInstall()' : ''].filter(Boolean);
  const installBody = installTasks.length ? `event.waitUntil(Promise.all([${installTasks.join(', ')}]));` : `event.waitUntil(Promise.resolve());`;
  const fetchBody = offline ? `
  if (!event.request || event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (vxOfflineShouldHandle(event.request)) { event.respondWith(vxOfflineNavigate(event)); return; }
  if (url.origin !== self.location.origin) return;
  if (typeof VX_PRECACHE_URLS !== 'undefined' && !url.search && VX_PRECACHE_URLS.has(url.pathname)) {
    event.respondWith(vxReadVerifiedPrecache(event.request).then((cached) => cached || fetch(event.request)));
    return;
  }
  ${runtimeCache ? `const rule = vxRuntimeRuleFor(event.request);
  if (!rule) return;
  event.respondWith(vxRuntimeHandle(event, rule));` : `// P5 owns navigation; non-navigation runtime caching remains disabled.`}` : runtimeCache ? `
  if (!event.request || event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  if (typeof VX_PRECACHE_URLS !== 'undefined' && !url.search && VX_PRECACHE_URLS.has(url.pathname)) {
    event.respondWith(vxReadVerifiedPrecache(event.request).then((cached) => cached || fetch(event.request)));
    return;
  }
  const rule = vxRuntimeRuleFor(event.request);
  if (!rule) return;
  event.respondWith(vxRuntimeHandle(event, rule));` : precache ? `
  if (!event.request || event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin || url.search || !VX_PRECACHE_URLS.has(url.pathname)) return;
  event.respondWith(vxReadVerifiedPrecache(event.request).then((cached) => cached || fetch(event.request)));` : `
  if (!event.request || event.request.method !== 'GET') return;
  // P2 owns the lifecycle but remains network-only when P3/P4/P5 caching is disabled.`;
  const pushEvents = descriptor.push ? `self.addEventListener('push', (event) => {
  event.waitUntil((async () => {
    let text = '';
    try { text = event.data && typeof event.data.text === 'function' ? event.data.text() : ''; } catch { text = ''; }
    const oversize = new TextEncoder().encode(text).byteLength > VX_P8_RAW_PUSH_MAX_BYTES;
    if (oversize) text = '';
    let displayed = false;
    if (!oversize && VX_PWA.notifications && text) {
      const parsed = vxP8NotificationEnvelope(text);
      if (parsed) { await self.registration.showNotification(parsed.title, parsed.options); displayed = true; }
    }
    await vxP8Broadcast({ type: 'push', data: text, displayed, oversize });
  })());
});

self.addEventListener('pushsubscriptionchange', (event) => {
  const oldSubscription = vxP8SubscriptionHint(event.oldSubscription);
  const newSubscription = vxP8SubscriptionHint(event.newSubscription);
  event.waitUntil(vxP8Broadcast({ type: 'push-subscription-change', oldSubscription, newSubscription }));
});

` : '';
  const notificationEvents = descriptor.notifications ? `self.addEventListener('notificationclick', (event) => { event.waitUntil(vxP8NotificationNavigate(event)); });

self.addEventListener('notificationclose', (event) => { event.waitUntil(vxP8Broadcast({ type: 'notification-close', tag: event.notification?.tag || '' })); });

` : '';
  const backgroundEvents = descriptor.background ? `${descriptor.background.sync ? `self.addEventListener('sync', (event) => {
  if (!event || typeof event.tag !== 'string' || !event.tag.startsWith(VX_P9_SYNC_PREFIX)) return;
  event.waitUntil(vxP9RunTask('sync', event.tag));
});

` : ''}${descriptor.background.periodicSync ? `self.addEventListener('periodicsync', (event) => {
  if (!event || typeof event.tag !== 'string' || !event.tag.startsWith(VX_P9_PERIODIC_PREFIX)) return;
  event.waitUntil(vxP9RunTask('periodic-sync', event.tag));
});

` : ''}` : '';
  return `'use strict';\nconst VX_PWA = Object.freeze(${metadata});\n${securitySource}\n${devtoolsSource}\n${precacheSource}\n${runtimeCacheSource}\n${offlineSource}\n${updateSource}\n${p8Source}\n${p9Source}\n` +
    `self.addEventListener('install', (event) => {\n  ${installBody}\n});\n\n` +
    `self.addEventListener('activate', (event) => {\n  event.waitUntil(Promise.all([vxSecurityRegisterCurrent(), ${updates ? 'vxUpdateRegisterCurrent()' : 'Promise.resolve()'}]));\n});\n\n` +
    `self.addEventListener('fetch', (event) => {${fetchBody}\n});\n\n` +
    pushEvents + notificationEvents + backgroundEvents +
    `const vxRenderInvalidationBroadcast = async (state, matched, invalidation) => {
  if (!self.clients || typeof self.clients.matchAll !== 'function') return;
  const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  for (const client of clients) client.postMessage({ vxPwa: 1, type: 'cache-coordination-state', state, matched, revision: VX_PWA.revision, invalidation });
};

` +
    `self.addEventListener('message', (event) => {
` +
    `  const data = event.data;\n` +
    `  if (!data || typeof data !== 'object' || data.vxPwa !== 1 || typeof data.type !== 'string') return;\n` +
    `  if (data.type === 'devtools-inspect') {\n` +
    `    if (!vxPWADevtoolsAllowsSource(event.source)) return;\n` +
    `    const port = event.ports && event.ports[0];\n` +
    `    if (!port || typeof port.postMessage !== 'function') return;\n` +
    `    event.waitUntil(vxPWADevtoolsInspect().then((payload) => port.postMessage(payload)).catch(() => port.postMessage({ vxPwa: 1, type: 'devtools-inspect', version: 1, revision: VX_PWA.revision, scope: VX_PWA.scope, precache: { configured: false, resources: 0, bytes: 0 }, caches: [], storage: { managedBytes: 0, managedCaches: 0 }, push: { configured: Boolean(VX_PWA.push) }, notifications: { configured: Boolean(VX_PWA.notifications) }, background: VX_PWA.background, resources: [], diagnostics: [], truncatedResources: false })));\n` +
    `    return;\n` +
    `  }\n` +
    `  if (data.type === 'status') {\n` +
    `    const payload = { vxPwa: 1, type: 'status', revision: VX_PWA.revision, configurationRevision: VX_PWA.configurationRevision, scope: VX_PWA.scope, precacheRevision: VX_PWA.precacheRevision, runtimeCacheRevision: VX_PWA.runtimeCacheRevision, offlineRevision: VX_PWA.offlineRevision, updatesRevision: VX_PWA.updatesRevision, updateStrategy: VX_PWA.updateStrategy, push: VX_PWA.push, notifications: VX_PWA.notifications, background: VX_PWA.background, security: { active: true, schemaVersion: VX_SECURITY.storage.schemaVersion, scopeFingerprint: VX_SECURITY.scopeFingerprint } };\n` +
    `    const port = event.ports && event.ports[0];\n` +
    `    if (port) port.postMessage(payload);\n` +
    `    else if (event.source && typeof event.source.postMessage === 'function') event.source.postMessage(payload);\n` +
    `    return;\n` +
    `  }\n` +
    `  if (data.type === 'purge-storage' && data.revision === VX_PWA.revision) { event.waitUntil(vxSecurityPurge()); return; }\n` +
    `  if (data.type === 'render-invalidation') {
` +
    `    const value = data.invalidation;
` +
    `    if (!value || value.schema !== 'vx.render-invalidation' || value.version !== 1 || !Array.isArray(value.tags) || value.tags.length === 0 || value.tags.length > 64) return;
` +
    `    const tags = [...new Set(value.tags.filter((tag) => typeof tag === 'string' && tag.length > 0 && tag.length <= 128 && !/[\\r\\n\\0]/.test(tag)))].sort();
` +
    `    if (!tags.length || tags.reduce((sum, tag) => sum + tag.length, 0) > 4096) return;
` +
    `    const mutationId = typeof value.mutationId === 'string' && /^[A-Za-z0-9][A-Za-z0-9._:-]{7,127}$/.test(value.mutationId) ? value.mutationId : undefined;
` +
    `    const invalidation = { schema: 'vx.render-invalidation', version: 1, tags, queries: [], ...(mutationId ? { mutationId } : {}), source: ['action','form','manual','replay'].includes(value.source) ? value.source : 'manual' };
` +
    `    event.waitUntil((async () => { const matched = typeof vxOfflineMarkStaleByTags === 'function' ? await vxOfflineMarkStaleByTags(tags, mutationId) : 0; await vxRenderInvalidationBroadcast(matched > 0 ? 'marked-stale' : (typeof vxOfflineMarkStaleByTags === 'function' ? 'no-match' : 'unsupported'), matched, invalidation); })());
` +
    `    return;
` +
    `  }
` +
    `  if (typeof vxUpdateReceiveClientRevision === 'function' && data.type === 'client-revision' && vxUpdateReceiveClientRevision(event, data)) return;\n` +
    `  if (typeof vxUpdateCoordinateCleanup === 'function' && data.type === 'cleanup-request' && data.revision === VX_PWA.revision) { event.waitUntil(vxUpdateCoordinateCleanup()); return; }\n` +
    `  if (data.type === 'activate-update' && data.revision === VX_PWA.revision) event.waitUntil(self.skipWaiting());\n` +
    `});\n`;
}

function addPrecacheRecord(target: Map<string, AssetRecord>, record: AssetRecord, source: 'critical' | 'additional'): void {
  if (!PRECACHE_KINDS.has(record.kind)) {
    if (source === 'critical') throw new Error(`VX_PWA_PRECACHE_KIND_DENIED: Critical asset '${record.publicPath}' has unsupported precache kind '${record.kind}'.`);
    throw new Error(`VX_PWA_PRECACHE_KIND_DENIED: Additional asset '${record.publicPath}' has unsupported precache kind '${record.kind}'.`);
  }
  target.set(record.publicPath, record);
}

function preferredRecord(manifest: AssetManifest, record: AssetRecord): AssetRecord {
  const preferredPath = manifest.bySource[record.sourcePath];
  if (preferredPath) return manifest.assets.find((candidate) => candidate.publicPath === preferredPath) ?? record;
  return record;
}

function resolveAdditionalAsset(manifest: AssetManifest, requested: string): AssetRecord | undefined {
  const direct = manifest.assets.find((asset) => asset.publicPath === requested);
  if (!direct) return undefined;
  return preferredRecord(manifest, direct);
}

function outputFilePath(clientDir: string, publicPath: string): string {
  const safe = safePublicAssetPath(publicPath).slice(1);
  const resolved = path.resolve(clientDir, safe);
  const root = path.resolve(clientDir);
  if (resolved === root || !resolved.startsWith(`${root}${path.sep}`)) throw new Error(`VX_PWA_PRECACHE_OUTPUT_INVALID: Unsafe output path '${publicPath}'.`);
  return resolved;
}

function combineEffectiveRevisions(configurationRevision: string, precacheRevision?: string, runtimeCacheRevision?: string, offlineRevision?: string, updatesRevision?: string): string {
  const parts = [configurationRevision, precacheRevision, runtimeCacheRevision, offlineRevision, updatesRevision].filter((value): value is string => typeof value === 'string');
  if (parts.length === 1) return configurationRevision;
  return `sha256:${createHash('sha256').update(parts.join('\n')).digest('hex')}`;
}

export function safeRootPath(value: string): boolean {
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//') || value.includes('\\') || value.includes('\0') || /[\r\n#]/.test(value)) return false;
  return !value.split('?', 1)[0]!.split('/').some((segment) => segment === '..');
}

export function safePublicAssetPath(value: string): string {
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//') || value.includes('\\') || value.includes('\0') || /[?#\r\n]/.test(value) || value.split('/').some((segment) => segment === '..')) {
    throw new TypeError(`VX service-worker precache asset '${String(value)}' must be an exact same-origin root-relative path.`);
  }
  return value;
}

export function boundedInteger(value: number, minimum: number, maximum: number, label: string): void {
  if (!Number.isSafeInteger(value) || value < minimum || value > maximum) throw new TypeError(`VX service-worker ${label} must be an integer between ${minimum} and ${maximum}.`);
}

function stableJson(value: unknown): string { return `${JSON.stringify(sortValue(value), null, 2)}\n`; }
function stableJsonValue(value: unknown): string { return JSON.stringify(sortValue(value)); }
function sortValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortValue);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b)).map(([key, child]) => [key, sortValue(child)]));
}
