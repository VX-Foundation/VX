import { createHash } from 'node:crypto';
import type { ServiceWorkerDescriptor } from '@vx-foundation/types';
import type { ServiceWorkerPrecacheManifest } from './service-workers.js';
import type { ServiceWorkerRuntimeCacheManifest } from './runtime-cache.js';
import type { ServiceWorkerOfflineManifest } from './offline.js';
import type { ServiceWorkerUpdateManifest } from './updates.js';

export const VX_PWA_SECURITY_MANIFEST = 'vx.pwa-security.json' as const;
export const VX_PWA_SECURITY_SCHEMA_VERSION = 1 as const;
const MAX_MANAGED_STORAGE_BYTES = 256 * 1024 * 1024;
const MAX_MANAGED_CACHES = 32;

export type PWASecurityDiagnosticCode =
  | 'VX_PWA_PRIVATE_RESPONSE_CACHE_DENIED'
  | 'VX_PWA_SET_COOKIE_CACHE_DENIED'
  | 'VX_PWA_VARY_CACHE_DENIED'
  | 'VX_PWA_CACHE_KEY_DENIED'
  | 'VX_PWA_CACHE_REDIRECT_DENIED'
  | 'VX_PWA_CACHE_BUDGET_EXCEEDED'
  | 'VX_PWA_PERSISTED_DATA_INTEGRITY_FAILED'
  | 'VX_PWA_SERVICE_WORKER_CODE_INTEGRITY_FAILED'
  | 'VX_PWA_SERVICE_WORKER_OWNERSHIP_MISMATCH'
  | 'VX_PWA_STORAGE_PURGED';

export interface ServiceWorkerSecurityPolicy {
  schema: 'vx.pwa-security-policy';
  version: 1;
  scope: string;
  scopeFingerprint: string;
  origin: 'same-origin';
  updateURL: '/vx-service-worker.js';
  updateViaCache: 'none';
  cacheKey: Readonly<{
    method: 'GET-only';
    query: 'denied';
    fragment: 'denied';
    credentialsMaterial: 'excluded';
    normalization: 'origin-plus-canonical-path';
  }>;
  privateResponses: Readonly<{
    default: 'deny';
    authorization: 'deny';
    credentialed: 'explicit-public-only';
    setCookie: 'deny-when-observable';
    vary: 'empty-only';
  }>;
  storage: Readonly<{
    schemaVersion: 1;
    registryCacheName: string;
    maxManagedCaches: number;
    maxManagedBytes: number;
    currentCaches: readonly string[];
    migration: 'scope-registry-plus-fingerprinted-cache-names';
    purge: 'explicit-current-scope-registry';
  }>;
  integrity: Readonly<{
    algorithm: 'sha256';
    precache: 'build-fingerprint-plus-read-verification';
    runtimeCache: 'entry-digest';
    offlineDocuments: 'entry-digest';
    securityRegistry: 'envelope-digest';
  }>;
  rollback: Readonly<{
    installFailure: 'previous-active-worker-retained';
    activationFailure: 'previous-active-worker-retained';
    staleCacheDeletion: 'coordinated-after-activation';
  }>;
  diagnostics: Readonly<{
    transport: 'service-worker-message-to-window-event';
    dedupe: 'code-plus-path-plus-resource';
    codes: readonly PWASecurityDiagnosticCode[];
  }>;
}

export type ServiceWorkerSecurityManifest = Omit<ServiceWorkerSecurityPolicy, 'schema'> & Readonly<{
  schema: 'vx.pwa-security';
  configurationRevision: string;
  effectiveRevision: string;
  scriptFingerprintAlgorithm: 'sha256';
  scriptFingerprint: string;
}>;

export function scopeFingerprint(scope: string): string {
  return createHash('sha256').update(scope).digest('hex').slice(0, 20);
}

export function createServiceWorkerSecurityPolicy(
  descriptor: ServiceWorkerDescriptor,
  precache: ServiceWorkerPrecacheManifest | undefined,
  runtimeCache: ServiceWorkerRuntimeCacheManifest | undefined,
  offline: ServiceWorkerOfflineManifest | undefined,
  updates: ServiceWorkerUpdateManifest | undefined
): ServiceWorkerSecurityPolicy {
  if (descriptor.updateViaCache !== 'none') {
    throw new Error('VX_PWA_UPDATE_CACHE_POLICY_DENIED: P10 requires serviceWorker.updateViaCache to remain none for the framework-owned worker.');
  }
  const scopeId = scopeFingerprint(descriptor.scope);
  const currentCaches = Object.freeze([
    ...(precache ? [precache.cacheName] : []),
    ...(runtimeCache ? runtimeCache.rules.flatMap((rule) => [rule.cacheName, rule.metadataCacheName]) : []),
    ...(offline ? [offline.cacheName, offline.metadataCacheName] : []),
    ...(updates ? [updates.registryCacheName] : []),
    `vx-pwa-security-registry-${scopeId}`
  ]);
  const uniqueCaches = Object.freeze([...new Set(currentCaches)].sort());
  if (uniqueCaches.length > MAX_MANAGED_CACHES) {
    throw new Error(`VX_PWA_STORAGE_CACHE_BUDGET_EXCEEDED: ${uniqueCaches.length} managed caches exceed the P10 hard limit ${MAX_MANAGED_CACHES}.`);
  }
  const maxManagedBytes = (
    (precache?.totalBytes ?? 0) +
    (runtimeCache?.rules.reduce((total, rule) => total + rule.maxBytes, 0) ?? 0) +
    (!offline ? 0 : offline.fallbackMaxBytes + (offline.documents === false ? 0 : offline.documents.maxBytes))
  );
  if (maxManagedBytes > MAX_MANAGED_STORAGE_BYTES) {
    throw new Error(`VX_PWA_STORAGE_BYTE_BUDGET_EXCEEDED: Configured managed storage ${maxManagedBytes} bytes exceeds the P10 hard limit ${MAX_MANAGED_STORAGE_BYTES}.`);
  }
  const codes = Object.freeze<PWASecurityDiagnosticCode[]>([
    'VX_PWA_PRIVATE_RESPONSE_CACHE_DENIED',
    'VX_PWA_SET_COOKIE_CACHE_DENIED',
    'VX_PWA_VARY_CACHE_DENIED',
    'VX_PWA_CACHE_KEY_DENIED',
    'VX_PWA_CACHE_REDIRECT_DENIED',
    'VX_PWA_CACHE_BUDGET_EXCEEDED',
    'VX_PWA_PERSISTED_DATA_INTEGRITY_FAILED',
    'VX_PWA_SERVICE_WORKER_CODE_INTEGRITY_FAILED',
    'VX_PWA_SERVICE_WORKER_OWNERSHIP_MISMATCH',
    'VX_PWA_STORAGE_PURGED'
  ]);
  return Object.freeze({
    schema: 'vx.pwa-security-policy',
    version: 1,
    scope: descriptor.scope,
    scopeFingerprint: scopeId,
    origin: 'same-origin',
    updateURL: '/vx-service-worker.js',
    updateViaCache: 'none',
    cacheKey: Object.freeze({ method: 'GET-only', query: 'denied', fragment: 'denied', credentialsMaterial: 'excluded', normalization: 'origin-plus-canonical-path' }),
    privateResponses: Object.freeze({ default: 'deny', authorization: 'deny', credentialed: 'explicit-public-only', setCookie: 'deny-when-observable', vary: 'empty-only' }),
    storage: Object.freeze({
      schemaVersion: 1,
      registryCacheName: `vx-pwa-security-registry-${scopeId}`,
      maxManagedCaches: MAX_MANAGED_CACHES,
      maxManagedBytes,
      currentCaches: uniqueCaches,
      migration: 'scope-registry-plus-fingerprinted-cache-names',
      purge: 'explicit-current-scope-registry'
    }),
    integrity: Object.freeze({ algorithm: 'sha256', precache: 'build-fingerprint-plus-read-verification', runtimeCache: 'entry-digest', offlineDocuments: 'entry-digest', securityRegistry: 'envelope-digest' }),
    rollback: Object.freeze({ installFailure: 'previous-active-worker-retained', activationFailure: 'previous-active-worker-retained', staleCacheDeletion: 'coordinated-after-activation' }),
    diagnostics: Object.freeze({ transport: 'service-worker-message-to-window-event', dedupe: 'code-plus-path-plus-resource', codes })
  });
}

export function createServiceWorkerSecurityManifest(
  policy: ServiceWorkerSecurityPolicy,
  configurationRevision: string,
  effectiveRevision: string,
  scriptFingerprint: string
): ServiceWorkerSecurityManifest {
  if (!/^sha256:[a-f0-9]{64}$/.test(scriptFingerprint)) throw new TypeError('VX PWA security script fingerprint must be sha256.');
  return Object.freeze({
    ...policy,
    schema: 'vx.pwa-security',
    configurationRevision,
    effectiveRevision,
    scriptFingerprintAlgorithm: 'sha256',
    scriptFingerprint
  });
}

export function renderSecurityWorkerSource(policy: ServiceWorkerSecurityPolicy): string {
  return `
const VX_SECURITY = Object.freeze(${JSON.stringify(policy)});
const VX_SECURITY_DIAGNOSTIC_KEYS = new Set();
const VX_SECURITY_DIAGNOSTIC_LOG = [];
const vxSecurityPath = (value) => { try { const url = new URL(value, self.location.origin); return url.origin === self.location.origin ? url.pathname : undefined; } catch { return undefined; } };
const vxSecurityBroadcast = async (message) => {
  if (!self.clients || typeof self.clients.matchAll !== 'function') return;
  const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  for (const client of windows) if (client && typeof client.postMessage === 'function') client.postMessage({ vxPwa: 1, type: 'security-diagnostic', ...message });
};
const vxSecurityDiagnostic = async (code, detail = {}) => {
  if (!VX_SECURITY.diagnostics.codes.includes(code)) return;
  const pathname = vxSecurityPath(detail.url || detail.pathname || '');
  const resource = typeof detail.resource === 'string' ? detail.resource : undefined;
  const key = code + '|' + (pathname || '') + '|' + (resource || '');
  if (VX_SECURITY_DIAGNOSTIC_KEYS.has(key)) return;
  VX_SECURITY_DIAGNOSTIC_KEYS.add(key);
  const diagnostic = { code, severity: code.endsWith('_FAILED') ? 'error' : 'warning', timestamp: Date.now(), ...(pathname ? { pathname } : {}), ...(resource ? { resource } : {}), ...(typeof detail.reason === 'string' ? { reason: detail.reason } : {}) };
  VX_SECURITY_DIAGNOSTIC_LOG.push(diagnostic); if (VX_SECURITY_DIAGNOSTIC_LOG.length > 100) VX_SECURITY_DIAGNOSTIC_LOG.splice(0, VX_SECURITY_DIAGNOSTIC_LOG.length - 100);
  await vxSecurityBroadcast(diagnostic);
};
const vxSecurityCacheKey = (request) => {
  if (!request || request.method !== 'GET') return undefined;
  let url; try { url = new URL(request.url); } catch { return undefined; }
  if (url.origin !== self.location.origin || url.username || url.password || url.search || url.hash) return undefined;
  return new Request(url.origin + url.pathname, { method: 'GET', credentials: 'omit', redirect: 'error' });
};
const vxSecurityDigest = async (buffer) => {
  const digest = await crypto.subtle.digest('SHA-256', buffer);
  return 'sha256:' + Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
};
// Accept-Encoding only selects the transport coding; a worker always observes the decoded body,
// so it cannot split one cache key into different representations.
const vxSecurityVary = (response) => String(response.headers.get('vary') || '').split(',').map((token) => token.trim()).filter((token) => token && token.toLowerCase() !== 'accept-encoding').join(', ');
const vxSecurityResponseURLMatches = (request, response) => {
  if (!response || response.redirected) return false;
  try {
    const requestURL = new URL(request.url); const responseURL = new URL(response.url || request.url);
    return responseURL.origin === self.location.origin && requestURL.origin === responseURL.origin && requestURL.pathname === responseURL.pathname && !requestURL.search && !responseURL.search;
  } catch { return false; }
};
const VX_SECURITY_REGISTRY_URL = new URL('/__vx_pwa_security_registry__/' + encodeURIComponent(VX_SECURITY.storage.registryCacheName), self.location.origin).href;
const vxSecurityEmptyRegistry = () => ({ schema: 'vx.pwa-security-registry', version: 1, scope: VX_SECURITY.scope, revisions: [] });
const vxSecurityRegistryDigest = async (registry) => vxSecurityDigest(new TextEncoder().encode(JSON.stringify(registry)));
const vxSecurityReadRegistry = async () => {
  const cache = await caches.open(VX_SECURITY.storage.registryCacheName);
  const response = await cache.match(VX_SECURITY_REGISTRY_URL);
  if (!response) return vxSecurityEmptyRegistry();
  try {
    const envelope = await response.json();
    if (!envelope || envelope.schema !== 'vx.pwa-security-registry-envelope' || envelope.version !== 1 || !/^sha256:[a-f0-9]{64}$/.test(String(envelope.digest)) || !envelope.payload) throw new Error('invalid registry envelope');
    const value = envelope.payload;
    if (!value || value.schema !== 'vx.pwa-security-registry' || value.version !== 1 || value.scope !== VX_SECURITY.scope || !Array.isArray(value.revisions)) throw new Error('invalid registry payload');
    if (await vxSecurityRegistryDigest(value) !== envelope.digest) throw new Error('registry digest mismatch');
    return value;
  } catch {
    await vxSecurityDiagnostic('VX_PWA_PERSISTED_DATA_INTEGRITY_FAILED', { resource: 'security-registry', reason: 'registry-envelope-or-digest-mismatch' });
    return vxSecurityEmptyRegistry();
  }
};
const vxSecurityWriteRegistry = async (registry) => {
  const cache = await caches.open(VX_SECURITY.storage.registryCacheName);
  const envelope = { schema: 'vx.pwa-security-registry-envelope', version: 1, digest: await vxSecurityRegistryDigest(registry), payload: registry };
  await cache.put(VX_SECURITY_REGISTRY_URL, new Response(JSON.stringify(envelope), { status: 200, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } }));
};
const vxSecurityRegisterCurrent = async () => {
  const registry = await vxSecurityReadRegistry();
  const previous = registry.revisions.filter((entry) => entry && entry.revision !== VX_PWA.revision && Array.isArray(entry.caches)).slice(-8);
  const current = { revision: VX_PWA.revision, schemaVersion: VX_SECURITY.storage.schemaVersion, caches: [...VX_SECURITY.storage.currentCaches], activatedAt: Date.now() };
  await vxSecurityWriteRegistry({ schema: 'vx.pwa-security-registry', version: 1, scope: VX_SECURITY.scope, revisions: [...previous, current] });
};
const vxSecurityPurge = async () => {
  const registry = await vxSecurityReadRegistry();
  const names = new Set(VX_SECURITY.storage.currentCaches);
  for (const entry of registry.revisions) if (entry && Array.isArray(entry.caches)) for (const name of entry.caches) if (typeof name === 'string') names.add(name);
  names.delete(VX_SECURITY.storage.registryCacheName);
  let deleted = 0;
  for (const name of names) if (await caches.delete(name)) deleted += 1;
  await vxSecurityWriteRegistry({ schema: 'vx.pwa-security-registry', version: 1, scope: VX_SECURITY.scope, revisions: [] });
  const diagnostic = { code: 'VX_PWA_STORAGE_PURGED', severity: 'info', timestamp: Date.now(), deleted }; VX_SECURITY_DIAGNOSTIC_LOG.push(diagnostic); if (VX_SECURITY_DIAGNOSTIC_LOG.length > 100) VX_SECURITY_DIAGNOSTIC_LOG.splice(0, VX_SECURITY_DIAGNOSTIC_LOG.length - 100);
  await vxSecurityBroadcast(diagnostic);
  return deleted;
};
`;
}
