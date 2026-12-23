import { createHash } from 'node:crypto';
import type { ServiceWorkerOfflineDescriptor } from '@vx-foundation/types';
import { scopeFingerprint } from './pwa-security.js';

export interface OfflineRouteGraphLike {
  routes: readonly Readonly<{
    id: string;
    path: string;
    parameters?: readonly unknown[];
    pagePath?: string;
    policy?: Readonly<{
      redirect?: unknown;
      cache?: Readonly<{ scope?: 'public' | 'private' | 'partitioned' }>;
    }>;
  }>[];
}

export interface ServiceWorkerOfflineManifest {
  schema: 'vx.offline';
  version: 2;
  configurationRevision: string;
  scope: string;
  entrySchema: 'vx.offline-document-entry';
  entryVersion: 1;
  revision: string;
  fallback: string;
  fallbackRoute: Readonly<{ id: string; path: string }>;
  strategy: 'network-first';
  networkTimeoutMs: number;
  fallbackMaxBytes: number;
  cacheName: string;
  metadataCacheName: string;
  documents: false | Readonly<{ maxEntries: number; maxBytes: number; maxDocumentBytes: number; maxAgeSeconds: number }>;
  safety: Readonly<{
    sameOriginOnly: true;
    navigationOnly: true;
    fallbackCredentials: 'omit';
    redirects: 'denied';
    privateResponses: 'denied';
    credentialedDocuments: 'explicit-public-only';
    setCookie: 'denied-when-observable';
    vary: 'empty-only';
    cacheKey: 'origin-plus-canonical-path';
    persistedIntegrity: 'sha256-entry-digest';
    queryDocumentCaching: 'denied';
    mutationReplay: 'not-supported';
    renderInvalidation: 'tag-mark-stale';
    staleCacheCleanup: 'deferred-to-update-lifecycle';
  }>;
}

export function validateOfflineDescriptor(value: ServiceWorkerOfflineDescriptor): ServiceWorkerOfflineDescriptor {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError('VX service-worker offline policy must be an object.');
  const fallback = safeRoutePath(value.fallback, 'offline.fallback');
  if (value.strategy !== 'network-first') throw new TypeError(`VX service-worker offline strategy '${String(value.strategy)}' is unsupported.`);
  boundedInteger(value.networkTimeoutMs, 100, 60_000, 'offline.networkTimeoutMs');
  let documents: ServiceWorkerOfflineDescriptor['documents'] = false;
  if (value.documents !== false) {
    const input = value.documents;
    boundedInteger(input.maxEntries, 1, 256, 'offline.documents.maxEntries');
    boundedInteger(input.maxBytes, 1024, 128 * 1024 * 1024, 'offline.documents.maxBytes');
    boundedInteger(input.maxDocumentBytes, 1024, 16 * 1024 * 1024, 'offline.documents.maxDocumentBytes');
    boundedInteger(input.maxAgeSeconds, 1, 30 * 24 * 60 * 60, 'offline.documents.maxAgeSeconds');
    if (input.maxDocumentBytes > input.maxBytes) throw new TypeError('VX service-worker offline.documents.maxDocumentBytes cannot exceed maxBytes.');
    documents = Object.freeze({ ...input });
  }
  return Object.freeze({ fallback, strategy: 'network-first', networkTimeoutMs: value.networkTimeoutMs, documents });
}

export function createOfflineManifest(value: ServiceWorkerOfflineDescriptor, graph: OfflineRouteGraphLike | undefined, scope: string, configurationRevision: string): ServiceWorkerOfflineManifest {
  const descriptor = validateOfflineDescriptor(value);
  if (!graph || !Array.isArray(graph.routes)) throw new Error('VX_PWA_OFFLINE_ROUTE_GRAPH_REQUIRED: P5 requires the final VX route graph before the service worker is emitted.');
  const route = graph.routes.find((candidate) => candidate.path === descriptor.fallback);
  if (!route) throw new Error(`VX_PWA_OFFLINE_FALLBACK_ROUTE_NOT_FOUND: Offline fallback '${descriptor.fallback}' is not an exact VX route.`);
  if ((route.parameters?.length ?? 0) > 0 || /[:*[]/.test(route.path)) throw new Error(`VX_PWA_OFFLINE_FALLBACK_DYNAMIC_ROUTE_DENIED: Offline fallback '${descriptor.fallback}' must be a static exact route.`);
  if (!route.pagePath) throw new Error(`VX_PWA_OFFLINE_FALLBACK_PAGE_REQUIRED: Offline fallback '${descriptor.fallback}' must resolve to a page route.`);
  if (route.policy?.redirect) throw new Error(`VX_PWA_OFFLINE_FALLBACK_REDIRECT_DENIED: Offline fallback '${descriptor.fallback}' cannot be a redirect route.`);
  const cacheScope = route.policy?.cache?.scope;
  if (cacheScope && cacheScope !== 'public') throw new Error(`VX_PWA_OFFLINE_FALLBACK_PRIVATE_ROUTE_DENIED: Offline fallback '${descriptor.fallback}' has route cache scope '${cacheScope}'. Use a public fallback route.`);
  const revisionSource = stableJsonValue({ version: 2, entryVersion: 1, scope, configurationRevision, descriptor, route: { id: route.id, path: route.path } });
  const revision = `sha256:${createHash('sha256').update(revisionSource).digest('hex')}`;
  const suffix = revision.slice('sha256:'.length, 'sha256:'.length + 16);
  const scopeId = scopeFingerprint(scope);
  return Object.freeze({
    schema: 'vx.offline', version: 2, configurationRevision, scope, entrySchema: 'vx.offline-document-entry', entryVersion: 1, revision,
    fallback: descriptor.fallback, fallbackRoute: Object.freeze({ id: route.id, path: route.path }), strategy: 'network-first', networkTimeoutMs: descriptor.networkTimeoutMs, fallbackMaxBytes: 4 * 1024 * 1024,
    cacheName: `vx-pwa-${scopeId}-offline-${suffix}`, metadataCacheName: `vx-pwa-${scopeId}-offline-${suffix}-meta`,
    documents: descriptor.documents === false ? false : Object.freeze({ ...descriptor.documents }),
    safety: Object.freeze({ sameOriginOnly: true, navigationOnly: true, fallbackCredentials: 'omit', redirects: 'denied', privateResponses: 'denied', credentialedDocuments: 'explicit-public-only', setCookie: 'denied-when-observable', vary: 'empty-only', cacheKey: 'origin-plus-canonical-path', persistedIntegrity: 'sha256-entry-digest', queryDocumentCaching: 'denied', mutationReplay: 'not-supported', renderInvalidation: 'tag-mark-stale', staleCacheCleanup: 'deferred-to-update-lifecycle' })
  });
}

export function renderOfflineWorkerSource(manifest: ServiceWorkerOfflineManifest): string {
  return `
const VX_OFFLINE = Object.freeze(${JSON.stringify(manifest)});
const vxOfflineTokens = (response) => String(response.headers.get('cache-control') || '').toLowerCase().split(',').map((token) => token.trim()).filter(Boolean);
const vxOfflineHTML = (response) => String(response.headers.get('content-type') || '').toLowerCase().includes('text/html');
const vxOfflineRenderTags = (response) => {
  const raw = String(response.headers.get('x-vx-render-tags') || '');
  if (!raw) return [];
  if (raw.length > 4096) return undefined;
  const tags = [];
  for (const part of raw.split(',')) {
    let tag; try { tag = decodeURIComponent(part); } catch { return undefined; }
    tag = String(tag || '').trim();
    if (!tag || tag.length > 128 || /[\\r\\n\\0]/.test(tag) || ['__proto__','prototype','constructor'].includes(tag)) return undefined;
    if (!tags.includes(tag)) tags.push(tag);
    if (tags.length > 64) return undefined;
  }
  return tags.sort();
};
const vxOfflinePublicResponse = async (request, response, requireExplicitPublic) => {
  if (!response || !response.ok || response.status !== 200 || response.type === 'opaque' || response.type === 'opaqueredirect' || !vxOfflineHTML(response)) return false;
  if (!vxSecurityResponseURLMatches(request, response)) { await vxSecurityDiagnostic('VX_PWA_CACHE_REDIRECT_DENIED', { url: request.url, resource: 'document', reason: 'redirect-or-response-url-mismatch' }); return false; }
  const vary = vxSecurityVary(response);
  if (vary) { await vxSecurityDiagnostic('VX_PWA_VARY_CACHE_DENIED', { url: request.url, resource: 'document', reason: vary === '*' ? 'vary-star' : 'vary-not-empty' }); return false; }
  if (response.headers.get('set-cookie')) { await vxSecurityDiagnostic('VX_PWA_SET_COOKIE_CACHE_DENIED', { url: request.url, resource: 'document', reason: 'set-cookie-observable' }); return false; }
  const tokens = vxOfflineTokens(response);
  if (tokens.some((token) => ['private','no-store','no-cache','must-revalidate','proxy-revalidate'].includes(token.split('=', 1)[0]))) { await vxSecurityDiagnostic('VX_PWA_PRIVATE_RESPONSE_CACHE_DENIED', { url: request.url, resource: 'document', reason: 'cache-control-private-or-non-storable' }); return false; }
  if (request.headers.has('authorization')) { await vxSecurityDiagnostic('VX_PWA_PRIVATE_RESPONSE_CACHE_DENIED', { url: request.url, resource: 'document', reason: 'authorization-header' }); return false; }
  if (requireExplicitPublic || request.credentials !== 'omit') {
    const explicitPublic = tokens.includes('public') && response.headers.get('x-vx-pwa-cache') === 'public';
    if (!explicitPublic) { await vxSecurityDiagnostic('VX_PWA_PRIVATE_RESPONSE_CACHE_DENIED', { url: request.url, resource: 'document', reason: 'credentialed-response-without-explicit-public-policy' }); return false; }
  }
  return true;
};
const vxOfflineMetadataRequest = (request) => { const key = vxSecurityCacheKey(request); return key ? new Request(key.url + '.__vx_offline_meta__', { method: 'GET', credentials: 'omit', redirect: 'error' }) : undefined; };
const vxOfflineInstall = async () => {
  const [cache, metadataCache] = await Promise.all([caches.open(VX_OFFLINE.cacheName), caches.open(VX_OFFLINE.metadataCacheName)]);
  const request = new Request(new URL(VX_OFFLINE.fallback, self.location.origin).href, { method: 'GET', credentials: 'omit', cache: 'reload', redirect: 'error', headers: { accept: 'text/html' } });
  const response = await fetch(request);
  if (!(await vxOfflinePublicResponse(request, response, false))) throw new Error('VX PWA offline fallback response is not safe to persist.');
  const key = vxSecurityCacheKey(request); const metaRequest = vxOfflineMetadataRequest(request); if (!key || !metaRequest) throw new Error('VX PWA offline fallback cache key is invalid.');
  const body = await response.clone().arrayBuffer(); if (body.byteLength > VX_OFFLINE.fallbackMaxBytes) throw new Error('VX PWA offline fallback exceeds the P10 fallback storage budget.');
  const digest = await vxSecurityDigest(body);
  await Promise.all([cache.put(key, response.clone()), metadataCache.put(metaRequest, new Response(JSON.stringify({ schema: VX_OFFLINE.entrySchema, version: VX_OFFLINE.entryVersion, revision: VX_OFFLINE.revision, storedAt: Date.now(), bytes: body.byteLength, digest, fallback: true }), { status: 200, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } }))]);
};
const vxOfflineReadMeta = async (request, metadataCache) => {
  const metaRequest = vxOfflineMetadataRequest(request); if (!metaRequest) return undefined;
  const response = await metadataCache.match(metaRequest); if (!response) return undefined;
  try {
    const value = await response.json();
    return value && value.schema === VX_OFFLINE.entrySchema && value.version === VX_OFFLINE.entryVersion && value.revision === VX_OFFLINE.revision && Number.isFinite(value.storedAt) && Number.isFinite(value.bytes) && /^sha256:[a-f0-9]{64}$/.test(String(value.digest)) ? value : undefined;
  } catch { return undefined; }
};
const vxOfflineDeleteDocument = async (request, cache, metadataCache) => {
  const key = vxSecurityCacheKey(request); const metaRequest = vxOfflineMetadataRequest(request); if (!key || !metaRequest) return;
  await Promise.all([cache.delete(key), metadataCache.delete(metaRequest)]);
};
const vxOfflineReadDocument = async (request) => {
  if (!VX_OFFLINE.documents) return undefined;
  const key = vxSecurityCacheKey(request); if (!key) return undefined;
  const [cache, metadataCache] = await Promise.all([caches.open(VX_OFFLINE.cacheName), caches.open(VX_OFFLINE.metadataCacheName)]);
  const response = await cache.match(key); if (!response) return undefined;
  const meta = await vxOfflineReadMeta(request, metadataCache);
  if (!meta || Date.now() - meta.storedAt > VX_OFFLINE.documents.maxAgeSeconds * 1000) { await vxOfflineDeleteDocument(request, cache, metadataCache); return undefined; }
  try {
    const body = await response.clone().arrayBuffer(); const digest = await vxSecurityDigest(body);
    if (body.byteLength !== meta.bytes || digest !== meta.digest) { await vxOfflineDeleteDocument(request, cache, metadataCache); await vxSecurityDiagnostic('VX_PWA_PERSISTED_DATA_INTEGRITY_FAILED', { url: request.url, resource: 'document', reason: 'offline-document-mismatch' }); return undefined; }
  } catch { await vxOfflineDeleteDocument(request, cache, metadataCache); await vxSecurityDiagnostic('VX_PWA_PERSISTED_DATA_INTEGRITY_FAILED', { url: request.url, resource: 'document', reason: 'offline-document-unreadable' }); return undefined; }
  return { response, stale: Number.isFinite(meta.invalidatedAt), meta };
};
const vxOfflineEnforceBudget = async (cache, metadataCache) => {
  if (!VX_OFFLINE.documents) return;
  const keys = await cache.keys(); const fallbackURL = new URL(VX_OFFLINE.fallback, self.location.origin).pathname; const entries = []; let total = 0;
  for (const key of keys) {
    if (new URL(key.url).pathname === fallbackURL) continue;
    const meta = await vxOfflineReadMeta(key, metadataCache);
    if (!meta || Date.now() - meta.storedAt > VX_OFFLINE.documents.maxAgeSeconds * 1000) { await vxOfflineDeleteDocument(key, cache, metadataCache); continue; }
    entries.push({ key, storedAt: meta.storedAt, bytes: meta.bytes }); total += meta.bytes;
  }
  entries.sort((a, b) => a.storedAt - b.storedAt);
  while (entries.length > VX_OFFLINE.documents.maxEntries || total > VX_OFFLINE.documents.maxBytes) {
    const oldest = entries.shift(); if (!oldest) break; await vxOfflineDeleteDocument(oldest.key, cache, metadataCache); total -= oldest.bytes;
    await vxSecurityDiagnostic('VX_PWA_CACHE_BUDGET_EXCEEDED', { url: oldest.key.url, resource: 'document', reason: 'evicted-oldest-entry' });
  }
};
const vxOfflineStoreDocument = async (request, response) => {
  if (!VX_OFFLINE.documents || !(await vxOfflinePublicResponse(request, response, true))) return;
  const key = vxSecurityCacheKey(request); const metaRequest = vxOfflineMetadataRequest(request); if (!key || !metaRequest) { await vxSecurityDiagnostic('VX_PWA_CACHE_KEY_DENIED', { url: request.url, resource: 'document', reason: 'non-normalizable-key' }); return; }
  const body = await response.clone().arrayBuffer();
  if (body.byteLength > VX_OFFLINE.documents.maxDocumentBytes || body.byteLength > VX_OFFLINE.documents.maxBytes) { await vxSecurityDiagnostic('VX_PWA_CACHE_BUDGET_EXCEEDED', { url: request.url, resource: 'document', reason: 'response-body' }); return; }
  const digest = await vxSecurityDigest(body);
  const tags = vxOfflineRenderTags(response);
  if (!tags) { await vxSecurityDiagnostic('VX_PWA_CACHE_KEY_DENIED', { url: request.url, resource: 'document', reason: 'invalid-render-tags' }); return; }
  const [cache, metadataCache] = await Promise.all([caches.open(VX_OFFLINE.cacheName), caches.open(VX_OFFLINE.metadataCacheName)]);
  await Promise.all([
    cache.put(key, response.clone()),
    metadataCache.put(metaRequest, new Response(JSON.stringify({ schema: VX_OFFLINE.entrySchema, version: VX_OFFLINE.entryVersion, revision: VX_OFFLINE.revision, storedAt: Date.now(), bytes: body.byteLength, digest, tags }), { status: 200, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } }))
  ]);
  await vxOfflineEnforceBudget(cache, metadataCache);
};
const vxOfflineMarkStaleByTags = async (inputTags, invalidationId) => {
  if (!VX_OFFLINE.documents || !Array.isArray(inputTags) || inputTags.length === 0 || inputTags.length > 64) return 0;
  const wanted = new Set(inputTags.filter((tag) => typeof tag === 'string' && tag.length > 0 && tag.length <= 128));
  if (wanted.size === 0) return 0;
  const [cache, metadataCache] = await Promise.all([caches.open(VX_OFFLINE.cacheName), caches.open(VX_OFFLINE.metadataCacheName)]);
  const keys = await cache.keys(); let matched = 0;
  for (const key of keys) {
    const meta = await vxOfflineReadMeta(key, metadataCache);
    if (!meta || meta.fallback === true || !Array.isArray(meta.tags) || !meta.tags.some((tag) => wanted.has(tag))) continue;
    if (invalidationId && meta.invalidationId === invalidationId) continue;
    const metaRequest = vxOfflineMetadataRequest(key); if (!metaRequest) continue;
    const next = { ...meta, invalidatedAt: Date.now(), ...(invalidationId ? { invalidationId } : {}) };
    await metadataCache.put(metaRequest, new Response(JSON.stringify(next), { status: 200, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } }));
    matched += 1;
  }
  return matched;
};
const vxOfflineNotify = async (state, pathname) => { if (!self.clients || typeof self.clients.matchAll !== 'function') return; const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true }); for (const client of clients) client.postMessage({ vxPwa: 1, type: 'navigation-state', state, pathname, revision: VX_OFFLINE.revision }); };
const vxOfflineFallback = async (event, url) => {
  if (!url.search) { const cached = await vxOfflineReadDocument(event.request); if (cached) { event.waitUntil(vxOfflineNotify(cached.stale ? 'stale' : 'cached', url.pathname)); return cached.response; } }
  const [cache, metadataCache] = await Promise.all([caches.open(VX_OFFLINE.cacheName), caches.open(VX_OFFLINE.metadataCacheName)]);
  const fallbackRequest = new Request(new URL(VX_OFFLINE.fallback, self.location.origin).href, { method: 'GET', credentials: 'omit' });
  const fallbackKey = vxSecurityCacheKey(fallbackRequest); const fallback = fallbackKey ? await cache.match(fallbackKey) : undefined; const fallbackMeta = await vxOfflineReadMeta(fallbackRequest, metadataCache);
  if (fallback && fallbackMeta && fallbackMeta.fallback === true) {
    try { const body = await fallback.clone().arrayBuffer(); const digest = await vxSecurityDigest(body); if (body.byteLength === fallbackMeta.bytes && digest === fallbackMeta.digest) { event.waitUntil(vxOfflineNotify('fallback', url.pathname)); return fallback; } } catch {}
    await vxOfflineDeleteDocument(fallbackRequest, cache, metadataCache); await vxSecurityDiagnostic('VX_PWA_PERSISTED_DATA_INTEGRITY_FAILED', { url: fallbackRequest.url, resource: 'offline-fallback', reason: 'fallback-mismatch' });
  }
  return new Response('Offline', { status: 503, headers: { 'content-type': 'text/plain; charset=utf-8' } });
};
const vxOfflineNavigate = async (event) => {
  const request = event.request; const url = new URL(request.url);
  const prepared = fetch(request).then((response) => ({ response, cacheCandidate: response.clone() }));
  event.waitUntil(prepared.then(({ cacheCandidate }) => vxOfflineStoreDocument(request, cacheCandidate)).catch(() => undefined));
  const timeout = new Promise((resolve) => setTimeout(() => resolve({ timeout: true }), VX_OFFLINE.networkTimeoutMs));
  const first = await Promise.race([prepared.then(({ response }) => ({ response })).catch((error) => ({ error })), timeout]);
  if (first && first.response) { event.waitUntil(vxOfflineNotify('network', url.pathname)); return first.response; }
  return vxOfflineFallback(event, url);
};
const vxOfflineShouldHandle = (request) => {
  if (!request || request.method !== 'GET' || request.mode !== 'navigate') return false;
  const url = new URL(request.url); if (url.origin !== self.location.origin) return false;
  if (request.headers.has('authorization') || request.headers.has('range')) return false;
  return true;
};
`;
}

function safeRoutePath(value: string, label: string): string {
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//') || value.includes('\\') || value.includes('\0') || /[?#\r\n]/.test(value) || value.split('/').some((segment) => segment === '..')) throw new TypeError(`VX service-worker ${label} must be an exact same-origin root-relative route.`);
  return value;
}
function boundedInteger(value: number, minimum: number, maximum: number, label: string): void {
  if (!Number.isSafeInteger(value) || value < minimum || value > maximum) throw new TypeError(`VX service-worker ${label} must be an integer between ${minimum} and ${maximum}.`);
}
function stableJsonValue(value: unknown): string { return JSON.stringify(sortValue(value)); }
function sortValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortValue);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b)).map(([key, child]) => [key, sortValue(child)]));
}
