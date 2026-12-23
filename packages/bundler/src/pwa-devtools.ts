/** Read-only PWA DevTools source injected into the framework-owned Service Worker. */
export function renderPWADevtoolsWorkerSource(): string {
  return `
const VX_PWA_DEVTOOLS_MAX_RESOURCES = 512;
const vxPWADevtoolsLabel = (resource) => ({ image: 'Images', font: 'Fonts', style: 'Styles', script: 'Scripts', media: 'Media', page: 'Pages' }[resource] || resource);
const vxPWADevtoolsPathname = (value) => { try { const url = new URL(value, self.location.origin); return url.origin === self.location.origin ? url.pathname : undefined; } catch { return undefined; } };
const vxPWADevtoolsAllowsSource = (source) => { try { if (!source || typeof source.url !== 'string') return false; const caller = new URL(source.url); const scope = new URL(VX_PWA.scope, self.location.origin); return caller.origin === self.location.origin && caller.pathname.startsWith(scope.pathname); } catch { return false; } };
const vxPWADevtoolsActivationTime = async (cacheNames) => {
  if (!cacheNames.has(VX_SECURITY.storage.registryCacheName)) return undefined;
  try {
    const registry = await vxSecurityReadRegistry();
    const current = Array.isArray(registry.revisions) ? registry.revisions.find((entry) => entry && entry.revision === VX_PWA.revision) : undefined;
    return current && Number.isFinite(current.activatedAt) ? current.activatedAt : undefined;
  } catch { return undefined; }
};
const vxPWADevtoolsResource = (resources, value) => {
  if (resources.length >= VX_PWA_DEVTOOLS_MAX_RESOURCES) return false;
  resources.push(value); return true;
};
const vxPWADevtoolsInspectPrecache = async (resources, activationTime, cacheNames) => {
  if (typeof VX_PRECACHE_ENTRIES === 'undefined' || typeof VX_PRECACHE_CACHE === 'undefined') return { configured: false, resources: 0, bytes: 0 };
  if (!cacheNames.has(VX_PRECACHE_CACHE)) return { configured: true, resources: 0, bytes: 0, revision: typeof VX_PWA.precacheRevision === 'string' ? VX_PWA.precacheRevision : undefined };
  const cache = await caches.open(VX_PRECACHE_CACHE); const keys = await cache.keys(); let entries = 0; let bytes = 0;
  for (const key of keys) {
    const pathname = vxPWADevtoolsPathname(key.url); if (!pathname) continue;
    const entry = VX_PRECACHE_BY_URL.get(pathname); if (!entry) continue;
    entries += 1; bytes += Number.isFinite(entry.bytes) ? entry.bytes : 0;
    vxPWADevtoolsResource(resources, { id: 'precache:' + pathname, pathname, url: key.url, cache: 'precache', resource: entry.kind || 'asset', strategy: 'critical', reason: 'precache policy → critical', source: 'VX Asset Graph ' + pathname, revision: entry.revision, bytes: entry.bytes || 0, ...(Number.isFinite(activationTime) ? { storedAt: activationTime } : {}) });
  }
  return { configured: true, resources: entries, bytes, revision: typeof VX_PWA.precacheRevision === 'string' ? VX_PWA.precacheRevision : undefined };
};
const vxPWADevtoolsInspectRuntime = async (resources, cacheNames) => {
  if (typeof VX_RUNTIME_CACHE_RULES === 'undefined') return [];
  const groups = [];
  for (const rule of VX_RUNTIME_CACHE_RULES) {
    if (!cacheNames.has(rule.cacheName) || !cacheNames.has(rule.metadataCacheName)) { groups.push({ resource: rule.resource, label: vxPWADevtoolsLabel(rule.resource), strategy: rule.strategy, entries: 0, bytes: 0, maxEntries: rule.maxEntries, maxBytes: rule.maxBytes, ttlSeconds: rule.maxAgeSeconds }); continue; }
    const [cache, metadataCache] = await Promise.all([caches.open(rule.cacheName), caches.open(rule.metadataCacheName)]);
    const keys = await cache.keys(); let entries = 0; let bytes = 0;
    for (const key of keys) {
      const meta = await vxRuntimeReadMetadata(rule, key, metadataCache); if (!meta) continue;
      const pathname = vxPWADevtoolsPathname(key.url); if (!pathname) continue;
      entries += 1; bytes += meta.bytes;
      vxPWADevtoolsResource(resources, { id: 'runtime:' + rule.resource + ':' + pathname, pathname, url: key.url, cache: 'runtime', resource: rule.resource, strategy: rule.strategy, reason: 'runtime cache policy → ' + rule.strategy, source: 'VX PWA runtime ' + rule.resource + ' policy', revision: meta.revision, bytes: meta.bytes, storedAt: meta.storedAt });
    }
    groups.push({ resource: rule.resource, label: vxPWADevtoolsLabel(rule.resource), strategy: rule.strategy, entries, bytes, maxEntries: rule.maxEntries, maxBytes: rule.maxBytes, ttlSeconds: rule.maxAgeSeconds });
  }
  return groups;
};
const vxPWADevtoolsInspectOffline = async (resources, cacheNames) => {
  if (typeof VX_OFFLINE === 'undefined') return [];
  if (!cacheNames.has(VX_OFFLINE.cacheName) || !cacheNames.has(VX_OFFLINE.metadataCacheName)) return VX_OFFLINE.documents ? [{ resource: 'page', label: 'Pages', strategy: VX_OFFLINE.strategy, entries: 0, bytes: 0, maxEntries: VX_OFFLINE.documents.maxEntries, maxBytes: VX_OFFLINE.documents.maxBytes, ttlSeconds: VX_OFFLINE.documents.maxAgeSeconds }] : [];
  const [cache, metadataCache] = await Promise.all([caches.open(VX_OFFLINE.cacheName), caches.open(VX_OFFLINE.metadataCacheName)]);
  const keys = await cache.keys(); let entries = 0; let bytes = 0;
  for (const key of keys) {
    const meta = await vxOfflineReadMeta(key, metadataCache); if (!meta) continue;
    const pathname = vxPWADevtoolsPathname(key.url); if (!pathname) continue;
    const fallback = meta.fallback === true;
    bytes += meta.bytes;
    if (!fallback) entries += 1;
    vxPWADevtoolsResource(resources, { id: (fallback ? 'offline-fallback:' : 'page:') + pathname, pathname, url: key.url, cache: fallback ? 'offline-fallback' : 'page', resource: fallback ? 'offline-fallback' : 'page', strategy: fallback ? 'install-fallback' : VX_OFFLINE.strategy, reason: fallback ? 'offline fallback → install' : 'PWA navigation policy → ' + VX_OFFLINE.strategy, source: fallback ? 'VX offline fallback route ' + VX_OFFLINE.fallback : 'VX Router route ' + pathname, revision: meta.revision, bytes: meta.bytes, storedAt: meta.storedAt, ...(Number.isFinite(meta.invalidatedAt) ? { stale: true, invalidatedAt: meta.invalidatedAt } : { stale: false }), ...(Array.isArray(meta.tags) ? { tags: meta.tags.slice(0, 64) } : {}) });
  }
  if (!VX_OFFLINE.documents) return [];
  return [{ resource: 'page', label: 'Pages', strategy: VX_OFFLINE.strategy, entries, bytes, maxEntries: VX_OFFLINE.documents.maxEntries, maxBytes: VX_OFFLINE.documents.maxBytes, ttlSeconds: VX_OFFLINE.documents.maxAgeSeconds }];
};
const vxPWADevtoolsInspect = async () => {
  const resources = []; const cacheNameList = await caches.keys(); const cacheNames = new Set(cacheNameList); const activationTime = await vxPWADevtoolsActivationTime(cacheNames);
  const precache = await vxPWADevtoolsInspectPrecache(resources, activationTime, cacheNames);
  const runtime = await vxPWADevtoolsInspectRuntime(resources, cacheNames);
  const offline = await vxPWADevtoolsInspectOffline(resources, cacheNames);
  const managed = new Set(VX_SECURITY.storage.currentCaches);
  const managedCaches = cacheNameList.filter((name) => managed.has(name)).length;
  const managedBytes = resources.reduce((total, entry) => total + (Number.isFinite(entry.bytes) ? entry.bytes : 0), 0);
  return { vxPwa: 1, type: 'devtools-inspect', version: 1, revision: VX_PWA.revision, configurationRevision: VX_PWA.configurationRevision, scope: VX_PWA.scope, updateStrategy: VX_PWA.updateStrategy, precache, caches: [...runtime, ...offline], storage: { managedBytes, managedCaches }, push: { configured: Boolean(VX_PWA.push) }, notifications: { configured: Boolean(VX_PWA.notifications) }, background: { sync: Boolean(VX_PWA.background && VX_PWA.background.sync), periodicSync: Boolean(VX_PWA.background && VX_PWA.background.periodicSync) }, resources, diagnostics: typeof VX_SECURITY_DIAGNOSTIC_LOG !== 'undefined' ? VX_SECURITY_DIAGNOSTIC_LOG.slice(-100) : [], truncatedResources: resources.length >= VX_PWA_DEVTOOLS_MAX_RESOURCES };
};
`;
}
