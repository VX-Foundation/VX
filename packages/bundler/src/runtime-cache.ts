import { createHash } from 'node:crypto';
import type {
  ServiceWorkerRuntimeCacheDescriptor,
  ServiceWorkerRuntimeCacheResource,
  ServiceWorkerRuntimeCacheRuleDescriptor,
  ServiceWorkerRuntimeCacheStrategy
} from '@vx-foundation/types';
import { scopeFingerprint } from './pwa-security.js';

const RESOURCES: readonly ServiceWorkerRuntimeCacheResource[] = ['image', 'font', 'style', 'script', 'media'];
const STRATEGIES: readonly ServiceWorkerRuntimeCacheStrategy[] = ['network-only', 'cache-only', 'cache-first', 'network-first', 'stale-while-revalidate'];
const CACHE_SCHEMA_VERSION = 2;
const ENTRY_SCHEMA = 'vx.runtime-cache-entry';

export interface ServiceWorkerRuntimeCacheRuleManifest extends ServiceWorkerRuntimeCacheRuleDescriptor {
  cacheName: string;
  metadataCacheName: string;
  fingerprint: string;
}

export interface ServiceWorkerRuntimeCacheManifest {
  schema: 'vx.runtime-cache';
  version: 2;
  configurationRevision: string;
  scope: string;
  cacheSchemaVersion: 2;
  entrySchema: typeof ENTRY_SCHEMA;
  entryVersion: 1;
  revision: string;
  rules: readonly ServiceWorkerRuntimeCacheRuleManifest[];
  safety: Readonly<{
    sameOriginOnly: true;
    navigation: 'excluded';
    genericFetch: 'excluded';
    queryStrings: 'excluded';
    authorization: 'denied';
    rangeRequests: 'denied';
    redirects: 'denied';
    opaqueResponses: 'denied';
    setCookie: 'denied-when-observable';
    vary: 'empty-only';
    credentialedResponses: 'explicit-public-only';
    cacheKey: 'origin-plus-canonical-path';
    persistedIntegrity: 'sha256-entry-digest';
    staleCacheCleanup: 'deferred-to-update-lifecycle';
  }>;
}

export function validateRuntimeCacheDescriptor(value: ServiceWorkerRuntimeCacheDescriptor): ServiceWorkerRuntimeCacheDescriptor {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError('VX service-worker runtimeCache policy must be an object.');
  if (!Array.isArray(value.rules) || value.rules.length === 0 || value.rules.length > RESOURCES.length) throw new TypeError(`VX service-worker runtimeCache.rules must contain between 1 and ${RESOURCES.length} rules.`);
  const seen = new Set<string>();
  const rules = value.rules.map((rule) => {
    const validated = validateRuntimeCacheRule(rule);
    if (seen.has(validated.resource)) throw new TypeError(`VX service-worker runtimeCache contains duplicate resource '${validated.resource}'.`);
    seen.add(validated.resource);
    return validated;
  }).sort((a, b) => a.resource.localeCompare(b.resource));
  return Object.freeze({ rules: Object.freeze(rules) });
}

export function createRuntimeCacheManifest(value: ServiceWorkerRuntimeCacheDescriptor, scope: string, configurationRevision: string): ServiceWorkerRuntimeCacheManifest {
  const descriptor = validateRuntimeCacheDescriptor(value);
  const scopeId = scopeFingerprint(scope);
  const revisionSource = stableJsonValue({ version: 2, cacheSchemaVersion: CACHE_SCHEMA_VERSION, scope, configurationRevision, rules: descriptor.rules });
  const revision = `sha256:${createHash('sha256').update(revisionSource).digest('hex')}`;
  const rules = descriptor.rules.map((rule) => {
    const fingerprint = ruleFingerprint(rule, scope, configurationRevision);
    return Object.freeze({
      ...rule,
      fingerprint,
      cacheName: `vx-pwa-${scopeId}-runtime-${rule.resource}-${fingerprint}`,
      metadataCacheName: `vx-pwa-${scopeId}-runtime-${rule.resource}-${fingerprint}-meta`
    });
  });
  return Object.freeze({
    schema: 'vx.runtime-cache',
    version: 2,
    configurationRevision,
    scope,
    cacheSchemaVersion: 2,
    entrySchema: ENTRY_SCHEMA,
    entryVersion: 1,
    revision,
    rules: Object.freeze(rules),
    safety: Object.freeze({
      sameOriginOnly: true,
      navigation: 'excluded',
      genericFetch: 'excluded',
      queryStrings: 'excluded',
      authorization: 'denied',
      rangeRequests: 'denied',
      redirects: 'denied',
      opaqueResponses: 'denied',
      setCookie: 'denied-when-observable',
      vary: 'empty-only',
      credentialedResponses: 'explicit-public-only',
      cacheKey: 'origin-plus-canonical-path',
      persistedIntegrity: 'sha256-entry-digest',
      staleCacheCleanup: 'deferred-to-update-lifecycle'
    })
  });
}

/** Browser/service-worker source for P10-hardened runtime caching. Navigation and generic fetch/API requests stay excluded. */
export function renderRuntimeCacheWorkerSource(manifest: ServiceWorkerRuntimeCacheManifest): string {
  const rules = JSON.stringify(manifest.rules);
  return `
const VX_RUNTIME_CACHE = Object.freeze(${JSON.stringify({ schema: manifest.schema, version: manifest.version, revision: manifest.revision, entrySchema: manifest.entrySchema, entryVersion: manifest.entryVersion })});
const VX_RUNTIME_CACHE_RULES = Object.freeze(${rules});
const VX_RUNTIME_CACHE_BY_RESOURCE = new Map(VX_RUNTIME_CACHE_RULES.map((rule) => [rule.resource, rule]));
const vxRuntimeResource = (request) => {
  switch (request.destination) {
    case 'image': return 'image';
    case 'font': return 'font';
    case 'style': return 'style';
    case 'script':
    case 'worker':
    case 'sharedworker': return 'script';
    case 'audio':
    case 'video':
    case 'track': return 'media';
    default: return undefined;
  }
};
const vxRuntimeRuleFor = (request) => {
  if (!request || request.method !== 'GET' || request.mode === 'navigate') return undefined;
  if (request.headers.has('authorization')) {
    void vxSecurityDiagnostic('VX_PWA_PRIVATE_RESPONSE_CACHE_DENIED', { url: request.url, resource: vxRuntimeResource(request), reason: 'authorization-header' });
    return undefined;
  }
  const key = vxSecurityCacheKey(request);
  if (!key) {
    void vxSecurityDiagnostic('VX_PWA_CACHE_KEY_DENIED', { url: request.url, resource: vxRuntimeResource(request), reason: 'non-normalizable-key' });
    return undefined;
  }
  if (request.headers.has('range')) return undefined;
  const url = new URL(key.url);
  if (typeof VX_PRECACHE_URLS !== 'undefined' && VX_PRECACHE_URLS.has(url.pathname)) return undefined;
  const resource = vxRuntimeResource(request);
  return resource ? VX_RUNTIME_CACHE_BY_RESOURCE.get(resource) : undefined;
};
const vxRuntimeCacheControlTokens = (response) => String(response.headers.get('cache-control') || '').toLowerCase().split(',').map((token) => token.trim()).filter(Boolean);
const vxRuntimeDecision = async (request, response, rule) => {
  const resource = rule.resource;
  if (!response || !response.ok || response.status !== 200 || response.type === 'opaque' || response.type === 'opaqueredirect') return { ok: false };
  if (!vxSecurityResponseURLMatches(request, response)) { await vxSecurityDiagnostic('VX_PWA_CACHE_REDIRECT_DENIED', { url: request.url, resource, reason: 'redirect-or-response-url-mismatch' }); return { ok: false }; }
  if (!vxSecurityCacheKey(request)) { await vxSecurityDiagnostic('VX_PWA_CACHE_KEY_DENIED', { url: request.url, resource, reason: 'non-normalizable-key' }); return { ok: false }; }
  if (request.headers.has('authorization')) { await vxSecurityDiagnostic('VX_PWA_PRIVATE_RESPONSE_CACHE_DENIED', { url: request.url, resource, reason: 'authorization-header' }); return { ok: false }; }
  const vary = vxSecurityVary(response);
  if (vary) { await vxSecurityDiagnostic('VX_PWA_VARY_CACHE_DENIED', { url: request.url, resource, reason: vary === '*' ? 'vary-star' : 'vary-not-empty' }); return { ok: false }; }
  if (response.headers.get('set-cookie')) { await vxSecurityDiagnostic('VX_PWA_SET_COOKIE_CACHE_DENIED', { url: request.url, resource, reason: 'set-cookie-observable' }); return { ok: false }; }
  const tokens = vxRuntimeCacheControlTokens(response);
  if (tokens.some((token) => ['private', 'no-store', 'no-cache', 'must-revalidate', 'proxy-revalidate'].includes(token.split('=', 1)[0]))) {
    await vxSecurityDiagnostic('VX_PWA_PRIVATE_RESPONSE_CACHE_DENIED', { url: request.url, resource, reason: 'cache-control-private-or-non-storable' });
    return { ok: false };
  }
  if (request.credentials !== 'omit') {
    const explicitPublic = tokens.includes('public') && response.headers.get('x-vx-pwa-cache') === 'public';
    if (!explicitPublic) { await vxSecurityDiagnostic('VX_PWA_PRIVATE_RESPONSE_CACHE_DENIED', { url: request.url, resource, reason: 'credentialed-response-without-explicit-public-policy' }); return { ok: false }; }
  }
  const contentLength = Number(response.headers.get('content-length'));
  if (Number.isFinite(contentLength) && contentLength > rule.maxResponseBytes) { await vxSecurityDiagnostic('VX_PWA_CACHE_BUDGET_EXCEEDED', { url: request.url, resource, reason: 'content-length' }); return { ok: false }; }
  return { ok: true };
};
const vxRuntimeMetadataRequest = (request) => {
  const key = vxSecurityCacheKey(request); if (!key) return undefined;
  return new Request(key.url + '.__vx_meta__', { method: 'GET', credentials: 'omit', redirect: 'error' });
};
const vxRuntimeReadMetadata = async (rule, request, metadataCache) => {
  const metaRequest = vxRuntimeMetadataRequest(request); if (!metaRequest) return undefined;
  const stored = await metadataCache.match(metaRequest);
  if (!stored) return undefined;
  try {
    const metadata = await stored.json();
    if (!metadata || metadata.schema !== VX_RUNTIME_CACHE.entrySchema || metadata.version !== VX_RUNTIME_CACHE.entryVersion || metadata.revision !== VX_RUNTIME_CACHE.revision || metadata.ruleFingerprint !== rule.fingerprint || !Number.isFinite(metadata.storedAt) || !Number.isFinite(metadata.bytes) || !/^sha256:[a-f0-9]{64}$/.test(String(metadata.digest))) return undefined;
    return metadata;
  } catch { return undefined; }
};
const vxRuntimeDelete = async (rule, request, cache, metadataCache) => {
  const key = vxSecurityCacheKey(request); const metaRequest = vxRuntimeMetadataRequest(request);
  if (!key || !metaRequest) return;
  await Promise.all([cache.delete(key), metadataCache.delete(metaRequest)]);
};
const vxRuntimeRead = async (rule, request) => {
  if (rule.strategy === 'network-only') return undefined;
  const key = vxSecurityCacheKey(request); if (!key) return undefined;
  const [cache, metadataCache] = await Promise.all([caches.open(rule.cacheName), caches.open(rule.metadataCacheName)]);
  const cached = await cache.match(key);
  if (!cached) return undefined;
  const metadata = await vxRuntimeReadMetadata(rule, request, metadataCache);
  if (!metadata || Date.now() - metadata.storedAt > rule.maxAgeSeconds * 1000) { await vxRuntimeDelete(rule, request, cache, metadataCache); return undefined; }
  try {
    const body = await cached.clone().arrayBuffer();
    const digest = await vxSecurityDigest(body);
    if (body.byteLength !== metadata.bytes || digest !== metadata.digest) {
      await vxRuntimeDelete(rule, request, cache, metadataCache);
      await vxSecurityDiagnostic('VX_PWA_PERSISTED_DATA_INTEGRITY_FAILED', { url: request.url, resource: rule.resource, reason: 'runtime-cache-entry-mismatch' });
      return undefined;
    }
  } catch {
    await vxRuntimeDelete(rule, request, cache, metadataCache);
    await vxSecurityDiagnostic('VX_PWA_PERSISTED_DATA_INTEGRITY_FAILED', { url: request.url, resource: rule.resource, reason: 'runtime-cache-entry-unreadable' });
    return undefined;
  }
  return cached;
};
const vxRuntimeEnforceBudget = async (rule, cache, metadataCache) => {
  const keys = await cache.keys(); const entries = []; let totalBytes = 0;
  for (const key of keys) {
    const metadata = await vxRuntimeReadMetadata(rule, key, metadataCache);
    if (!metadata || Date.now() - metadata.storedAt > rule.maxAgeSeconds * 1000) { await vxRuntimeDelete(rule, key, cache, metadataCache); continue; }
    entries.push({ key, storedAt: metadata.storedAt, bytes: metadata.bytes }); totalBytes += metadata.bytes;
  }
  entries.sort((a, b) => a.storedAt - b.storedAt);
  while (entries.length > rule.maxEntries || totalBytes > rule.maxBytes) {
    const oldest = entries.shift(); if (!oldest) break;
    await vxRuntimeDelete(rule, oldest.key, cache, metadataCache); totalBytes -= oldest.bytes;
    await vxSecurityDiagnostic('VX_PWA_CACHE_BUDGET_EXCEEDED', { url: oldest.key.url, resource: rule.resource, reason: 'evicted-oldest-entry' });
  }
};
const vxRuntimeStore = async (rule, request, response) => {
  if (rule.strategy === 'network-only') return;
  const decision = await vxRuntimeDecision(request, response, rule); if (!decision.ok) return;
  const key = vxSecurityCacheKey(request); const metaRequest = vxRuntimeMetadataRequest(request); if (!key || !metaRequest) return;
  const body = await response.clone().arrayBuffer();
  if (body.byteLength > rule.maxResponseBytes || body.byteLength > rule.maxBytes) { await vxSecurityDiagnostic('VX_PWA_CACHE_BUDGET_EXCEEDED', { url: request.url, resource: rule.resource, reason: 'response-body' }); return; }
  const digest = await vxSecurityDigest(body);
  const [cache, metadataCache] = await Promise.all([caches.open(rule.cacheName), caches.open(rule.metadataCacheName)]);
  const metadata = new Response(JSON.stringify({ schema: VX_RUNTIME_CACHE.entrySchema, version: VX_RUNTIME_CACHE.entryVersion, revision: VX_RUNTIME_CACHE.revision, ruleFingerprint: rule.fingerprint, storedAt: Date.now(), bytes: body.byteLength, digest }), { status: 200, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
  await Promise.all([cache.put(key, response.clone()), metadataCache.put(metaRequest, metadata)]);
  await vxRuntimeEnforceBudget(rule, cache, metadataCache);
};
const vxRuntimeFetchStoreBeforeReturn = async (event, rule) => { const response = await fetch(event.request); await vxRuntimeStore(rule, event.request, response).catch(() => undefined); return response; };
const vxRuntimeStartNetwork = (event, rule) => {
  const prepared = fetch(event.request).then((response) => ({ response, cacheCandidate: response.clone() }));
  event.waitUntil(prepared.then(({ cacheCandidate }) => vxRuntimeStore(rule, event.request, cacheCandidate)).catch(() => undefined));
  return prepared.then(({ response }) => response);
};
const vxRuntimeNetworkFirst = async (event, rule) => {
  const network = vxRuntimeStartNetwork(event, rule); const timeoutMs = rule.networkTimeoutMs || 3000;
  const timeout = new Promise((resolve) => setTimeout(() => resolve({ timeout: true }), timeoutMs));
  const first = await Promise.race([network.then((response) => ({ response })).catch((error) => ({ error })), timeout]);
  if (first && first.response) return first.response;
  const cached = await vxRuntimeRead(rule, event.request); if (cached) return cached;
  return network;
};
const vxRuntimeHandle = async (event, rule) => {
  switch (rule.strategy) {
    case 'network-only': return fetch(event.request);
    case 'cache-only': return (await vxRuntimeRead(rule, event.request)) || new Response('', { status: 504, statusText: 'VX Runtime Cache Miss' });
    case 'cache-first': { const cached = await vxRuntimeRead(rule, event.request); return cached || vxRuntimeFetchStoreBeforeReturn(event, rule); }
    case 'network-first': return vxRuntimeNetworkFirst(event, rule);
    case 'stale-while-revalidate': { const network = vxRuntimeStartNetwork(event, rule); const cached = await vxRuntimeRead(rule, event.request); return cached || network; }
    default: return fetch(event.request);
  }
};
`;
}

function validateRuntimeCacheRule(value: ServiceWorkerRuntimeCacheRuleDescriptor): ServiceWorkerRuntimeCacheRuleDescriptor {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError('VX service-worker runtimeCache rule must be an object.');
  if (!RESOURCES.includes(value.resource)) throw new TypeError(`VX service-worker runtimeCache resource '${String(value.resource)}' is unsupported.`);
  if (!STRATEGIES.includes(value.strategy)) throw new TypeError(`VX service-worker runtimeCache strategy '${String(value.strategy)}' is unsupported.`);
  boundedInteger(value.maxEntries, 1, 4096, 'runtimeCache.maxEntries');
  boundedInteger(value.maxBytes, 1024, 512 * 1024 * 1024, 'runtimeCache.maxBytes');
  boundedInteger(value.maxResponseBytes, 1, 128 * 1024 * 1024, 'runtimeCache.maxResponseBytes');
  boundedInteger(value.maxAgeSeconds, 1, 365 * 24 * 60 * 60, 'runtimeCache.maxAgeSeconds');
  if (value.maxResponseBytes > value.maxBytes) throw new TypeError('VX service-worker runtimeCache.maxResponseBytes cannot exceed maxBytes.');
  if (value.strategy === 'network-first') boundedInteger(value.networkTimeoutMs ?? 3000, 50, 60_000, 'runtimeCache.networkTimeoutMs');
  else if (value.networkTimeoutMs !== undefined) throw new TypeError("VX service-worker runtimeCache.networkTimeoutMs is only valid with strategy 'network-first'.");
  return Object.freeze({ resource: value.resource, strategy: value.strategy, maxEntries: value.maxEntries, maxBytes: value.maxBytes, maxResponseBytes: value.maxResponseBytes, maxAgeSeconds: value.maxAgeSeconds, ...(value.strategy === 'network-first' ? { networkTimeoutMs: value.networkTimeoutMs ?? 3000 } : {}) });
}

function ruleFingerprint(rule: ServiceWorkerRuntimeCacheRuleDescriptor, scope: string, configurationRevision: string): string {
  return createHash('sha256').update(stableJsonValue({ cacheSchemaVersion: CACHE_SCHEMA_VERSION, scope, configurationRevision, rule })).digest('hex').slice(0, 16);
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
