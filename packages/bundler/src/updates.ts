import { createHash } from 'node:crypto';
import type { ServiceWorkerUpdateDescriptor } from '@vx-foundation/types';

export interface ServiceWorkerUpdateManifest {
  schema: 'vx.updates';
  version: 1;
  revision: string;
  strategy: ServiceWorkerUpdateDescriptor['strategy'];
  coordinationTimeoutMs: number;
  registryCacheName: string;
  currentCaches: readonly string[];
  activation: 'revision-gated';
  clientsClaim: false;
  cleanup: Readonly<{
    mode: 'coordinated-exact-registry';
    unknownClients: 'defer';
    unregisteredCaches: 'preserve';
    failure: 'preserve-stale-caches';
  }>;
  recovery: Readonly<{
    installFailure: 'previous-active-worker-retained';
    activationFailure: 'previous-active-worker-retained';
  }>;
}

export function validateUpdateDescriptor(value: ServiceWorkerUpdateDescriptor): ServiceWorkerUpdateDescriptor {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError('VX service-worker updates policy must be an object.');
  if (!['prompt', 'on-reload', 'automatic-safe', 'manual'].includes(value.strategy)) throw new TypeError(`VX service-worker update strategy '${String(value.strategy)}' is unsupported.`);
  if (!Number.isSafeInteger(value.coordinationTimeoutMs) || value.coordinationTimeoutMs < 250 || value.coordinationTimeoutMs > 10_000) throw new TypeError('VX service-worker updates.coordinationTimeoutMs must be an integer between 250 and 10000.');
  return Object.freeze({ strategy: value.strategy, coordinationTimeoutMs: value.coordinationTimeoutMs });
}

export function createUpdateManifest(
  descriptor: ServiceWorkerUpdateDescriptor,
  scope: string,
  currentCaches: readonly string[]
): ServiceWorkerUpdateManifest {
  const policy = validateUpdateDescriptor(descriptor);
  const caches = Object.freeze([...new Set(currentCaches.filter(Boolean))].sort());
  const scopeFingerprint = createHash('sha256').update(scope).digest('hex').slice(0, 20);
  const registryCacheName = `vx-update-registry-${scopeFingerprint}`;
  const revisionSource = stableJsonValue({ version: 1, scope, policy, currentCaches: caches, registryCacheName });
  const revision = `sha256:${createHash('sha256').update(revisionSource).digest('hex')}`;
  return Object.freeze({
    schema: 'vx.updates',
    version: 1,
    revision,
    strategy: policy.strategy,
    coordinationTimeoutMs: policy.coordinationTimeoutMs,
    registryCacheName,
    currentCaches: caches,
    activation: 'revision-gated',
    clientsClaim: false,
    cleanup: Object.freeze({ mode: 'coordinated-exact-registry', unknownClients: 'defer', unregisteredCaches: 'preserve', failure: 'preserve-stale-caches' }),
    recovery: Object.freeze({ installFailure: 'previous-active-worker-retained', activationFailure: 'previous-active-worker-retained' })
  });
}

export function renderUpdateWorkerSource(manifest: ServiceWorkerUpdateManifest): string {
  return `
const VX_UPDATE = Object.freeze(${JSON.stringify(manifest)});
const VX_UPDATE_REGISTRY_URL = new URL('/__vx_pwa_update_registry__/' + encodeURIComponent(VX_UPDATE.registryCacheName), self.location.origin).href;
const VX_UPDATE_PROBES = new Map();
const vxUpdateScopePath = new URL(VX_PWA.scope, self.location.origin).pathname;
const vxUpdateClientInScope = (client) => { try { const path = new URL(client.url).pathname; return path === vxUpdateScopePath || path.startsWith(vxUpdateScopePath.endsWith('/') ? vxUpdateScopePath : vxUpdateScopePath + '/'); } catch { return false; } };
const vxUpdateReadRegistry = async () => {
  const cache = await caches.open(VX_UPDATE.registryCacheName);
  const response = await cache.match(VX_UPDATE_REGISTRY_URL);
  if (!response) return { schema: 'vx.update-registry', version: 1, scope: VX_PWA.scope, revisions: [] };
  try {
    const value = await response.json();
    if (!value || value.schema !== 'vx.update-registry' || value.version !== 1 || value.scope !== VX_PWA.scope || !Array.isArray(value.revisions)) throw new Error('invalid registry');
    return value;
  } catch {
    return { schema: 'vx.update-registry', version: 1, scope: VX_PWA.scope, revisions: [] };
  }
};
const vxUpdateWriteRegistry = async (registry) => {
  const cache = await caches.open(VX_UPDATE.registryCacheName);
  await cache.put(VX_UPDATE_REGISTRY_URL, new Response(JSON.stringify(registry), { status: 200, headers: { 'content-type': 'application/json' } }));
};
const vxUpdateRegisterCurrent = async () => {
  const registry = await vxUpdateReadRegistry();
  const previous = registry.revisions.filter((entry) => entry && entry.revision !== VX_PWA.revision && Array.isArray(entry.caches));
  const current = { revision: VX_PWA.revision, caches: [...VX_UPDATE.currentCaches], activatedAt: Date.now() };
  await vxUpdateWriteRegistry({ schema: 'vx.update-registry', version: 1, scope: VX_PWA.scope, revisions: [...previous, current] });
};
const vxUpdateNotify = async (state, detail = {}) => {
  if (!self.clients || typeof self.clients.matchAll !== 'function') return;
  const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  for (const client of clients) if (vxUpdateClientInScope(client)) client.postMessage({ vxPwa: 1, type: 'update-cleanup-state', state, revision: VX_PWA.revision, ...detail });
};
const vxUpdateProbeClients = async () => {
  if (!self.clients || typeof self.clients.matchAll !== 'function') return { safe: false, reason: 'clients-api-unavailable', clients: 0, responses: 0 };
  const clients = (await self.clients.matchAll({ type: 'window', includeUncontrolled: true })).filter(vxUpdateClientInScope);
  if (clients.length === 0) return { safe: true, reason: 'no-window-clients', clients: 0, responses: 0 };
  const probeId = VX_PWA.revision.slice(-16) + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
  const pending = new Map(clients.map((client) => [client.id, undefined]));
  const result = await new Promise((resolve) => {
    const finish = () => {
      const values = [...pending.values()];
      const responses = values.filter((value) => typeof value === 'string').length;
      const safe = responses === clients.length && values.every((value) => value === VX_PWA.revision);
      resolve({ safe, reason: safe ? 'all-clients-current' : responses < clients.length ? 'unresponsive-client' : 'old-revision-client', clients: clients.length, responses });
    };
    const timer = setTimeout(() => { VX_UPDATE_PROBES.delete(probeId); finish(); }, VX_UPDATE.coordinationTimeoutMs);
    VX_UPDATE_PROBES.set(probeId, { pending, finish: () => { clearTimeout(timer); VX_UPDATE_PROBES.delete(probeId); finish(); } });
    for (const client of clients) client.postMessage({ vxPwa: 1, type: 'update-probe', probeId, revision: VX_PWA.revision });
  });
  return result;
};
const vxUpdateReceiveClientRevision = (event, data) => {
  if (!data || typeof data.probeId !== 'string' || typeof data.controllerRevision !== 'string') return false;
  const probe = VX_UPDATE_PROBES.get(data.probeId);
  const clientId = event.source && typeof event.source.id === 'string' ? event.source.id : undefined;
  if (!probe || !clientId || !probe.pending.has(clientId)) return false;
  probe.pending.set(clientId, data.controllerRevision);
  if ([...probe.pending.values()].every((value) => typeof value === 'string')) probe.finish();
  return true;
};
const vxUpdateCoordinateCleanup = async () => {
  try {
    await vxUpdateRegisterCurrent();
    const safety = await vxUpdateProbeClients();
    if (!safety.safe) { await vxUpdateNotify('deferred', safety); return { state: 'deferred', ...safety }; }
    const registry = await vxUpdateReadRegistry();
    const current = new Set(VX_UPDATE.currentCaches);
    const stale = registry.revisions.filter((entry) => entry && entry.revision !== VX_PWA.revision && Array.isArray(entry.caches));
    const deletions = new Set();
    for (const entry of stale) for (const cacheName of entry.caches) if (typeof cacheName === 'string' && cacheName !== VX_UPDATE.registryCacheName && !current.has(cacheName)) deletions.add(cacheName);
    let deleted = 0;
    for (const cacheName of deletions) if (await caches.delete(cacheName)) deleted += 1;
    await vxUpdateWriteRegistry({ schema: 'vx.update-registry', version: 1, scope: VX_PWA.scope, revisions: [{ revision: VX_PWA.revision, caches: [...VX_UPDATE.currentCaches], activatedAt: Date.now() }] });
    await vxUpdateNotify('cleaned', { deleted, clients: safety.clients, responses: safety.responses });
    return { state: 'cleaned', deleted };
  } catch (error) {
    await vxUpdateNotify('failed', { message: error instanceof Error ? error.message : String(error) });
    return { state: 'failed' };
  }
};
`;
}

function stableJsonValue(value: unknown): string { return JSON.stringify(sortValue(value)); }
function sortValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortValue);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b)).map(([key, child]) => [key, sortValue(child)]));
}
