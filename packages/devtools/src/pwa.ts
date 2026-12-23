import type { DevtoolsBridge } from './bridge.js';

export type PWAInspectorServiceWorkerStatus = 'activated' | 'waiting' | 'installing' | 'not-registered' | 'unsupported';
export type PWAInspectorUpdateState = 'current' | 'waiting' | 'updating' | 'unavailable';

export interface PWAInspectorResource {
  readonly id: string;
  readonly pathname: string;
  readonly url?: string;
  readonly cache: 'precache' | 'runtime' | 'page' | 'offline-fallback';
  readonly resource: string;
  readonly strategy: string;
  readonly reason: string;
  readonly source: string;
  readonly revision?: string;
  readonly bytes: number;
  readonly storedAt?: number;
  readonly stale?: boolean;
  readonly invalidatedAt?: number;
  readonly tags?: readonly string[];
}

export interface PWAInspectorCacheGroup {
  readonly resource: string;
  readonly label: string;
  readonly strategy: string;
  readonly entries: number;
  readonly bytes: number;
  readonly maxEntries?: number;
  readonly maxBytes?: number;
  readonly ttlSeconds?: number;
}

export interface PWAInspectorDiagnostic {
  readonly code: string;
  readonly severity: 'info' | 'warning' | 'error';
  readonly timestamp?: number;
  readonly pathname?: string;
  readonly resource?: string;
  readonly reason?: string;
}

export interface PWAInspectorSnapshot {
  readonly version: 1;
  readonly generatedAt: number;
  readonly serviceWorker: Readonly<{
    status: PWAInspectorServiceWorkerStatus;
    configured: boolean;
    scope?: string;
    scriptURL?: string;
    version?: string;
    configurationRevision?: string;
    scriptFingerprint?: string;
    integrity?: 'verified-artifact' | 'artifact-unavailable';
  }>;
  readonly manifest: Readonly<{
    configured: boolean;
    href?: string;
    valid: boolean;
    installableMetadata: boolean;
    name?: string;
    iconCount: number;
  }>;
  readonly precache: Readonly<{
    configured: boolean;
    resources: number;
    bytes: number;
    revision?: string;
  }>;
  readonly caches: readonly PWAInspectorCacheGroup[];
  readonly network: 'online' | 'offline' | 'unknown';
  readonly update: Readonly<{
    state: PWAInspectorUpdateState;
    strategy?: string;
    revision?: string;
  }>;
  readonly storage: Readonly<{
    managedBytes: number;
    managedCaches: number;
    originUsageBytes?: number;
    quotaBytes?: number;
  }>;
  readonly push: Readonly<{
    configured: boolean;
    subscription: 'active' | 'none' | 'unknown';
  }>;
  readonly notifications: Readonly<{
    configured: boolean;
    permission: NotificationPermission | 'unsupported';
  }>;
  readonly background: Readonly<{
    sync: boolean;
    periodicSync: boolean;
  }>;
  readonly resources: readonly PWAInspectorResource[];
  readonly diagnostics: readonly PWAInspectorDiagnostic[];
  readonly truncatedResources: boolean;
}

export interface PWAInspectorConnectionOptions {
  /** Poll interval in milliseconds. Defaults to 2000. Set 0 for manual refresh only. */
  readonly intervalMs?: number;
  /** Same-origin service-worker descriptor URL. */
  readonly serviceWorkerManifest?: string;
  /** Same-origin P10 security descriptor URL. */
  readonly securityManifest?: string;
  /** Injection point for testing or non-browser runtimes. */
  readonly fetch?: typeof globalThis.fetch;
}

export interface PWAInspectorConnection {
  refresh(): Promise<PWAInspectorSnapshot>;
  dispose(): void;
}

interface WorkerInspectorPayload {
  version: 1;
  revision?: string;
  configurationRevision?: string;
  scope?: string;
  updateStrategy?: string;
  precache?: { configured?: boolean; resources?: number; bytes?: number; revision?: string };
  caches?: unknown[];
  storage?: { managedBytes?: number; managedCaches?: number };
  push?: { configured?: boolean };
  notifications?: { configured?: boolean };
  background?: { sync?: boolean; periodicSync?: boolean };
  resources?: unknown[];
  diagnostics?: unknown[];
  truncatedResources?: boolean;
}

/**
 * Polls the currently inspected origin and the framework-owned Service Worker.
 * The connection is observational and never mutates registration, cache, update,
 * notification permission, push subscription, or application state.
 */
export function connectPWAInspector(
  bridge: DevtoolsBridge,
  options: PWAInspectorConnectionOptions = {}
): PWAInspectorConnection {
  const intervalMs = clampInterval(options.intervalMs ?? 2000);
  let active = true;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let refreshQueued = false;

  const schedule = (): void => {
    if (!active || intervalMs === 0) return;
    // Nobody reads the inspector of a background tab; the next tick after it returns catches up.
    timer = setTimeout(() => { if (pageHidden()) schedule(); else void refresh().finally(schedule); }, intervalMs);
  };
  const pageHidden = (): boolean => typeof document !== 'undefined' && document.visibilityState === 'hidden';
  const refresh = async (): Promise<PWAInspectorSnapshot> => {
    const snapshot = await collectPWAInspectorSnapshot(options);
    if (active) bridge.emit('pwa', 'snapshot', 'pwa:browser', snapshot);
    return snapshot;
  };
  const queueRefresh = (): void => {
    if (!active || refreshQueued) return;
    refreshQueued = true;
    queueMicrotask(() => { refreshQueued = false; void refresh(); });
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('online', queueRefresh);
    window.addEventListener('offline', queueRefresh);
    navigator.serviceWorker?.addEventListener('controllerchange', queueRefresh);
    navigator.serviceWorker?.addEventListener('message', queueRefresh);
  }
  if (intervalMs > 0) void refresh().finally(schedule);
  return {
    refresh,
    dispose() {
      active = false;
      if (timer !== undefined) clearTimeout(timer);
      if (typeof window !== 'undefined') {
        window.removeEventListener('online', queueRefresh);
        window.removeEventListener('offline', queueRefresh);
        navigator.serviceWorker?.removeEventListener('controllerchange', queueRefresh);
        navigator.serviceWorker?.removeEventListener('message', queueRefresh);
      }
    }
  };
}

export async function collectPWAInspectorSnapshot(options: PWAInspectorConnectionOptions = {}): Promise<PWAInspectorSnapshot> {
  const fetcher = options.fetch ?? globalThis.fetch;
  const serviceWorkerManifest = await readJSON(options.serviceWorkerManifest ?? '/vx.service-worker.json', fetcher);
  const securityManifest = await readJSON(options.securityManifest ?? '/vx.pwa-security.json', fetcher);
  const manifest = await inspectWebManifest(fetcher);
  const registration = await resolveRegistration();
  const workerPayload = registration ? await inspectWorker(registration) : undefined;
  const storageEstimate = await readStorageEstimate();
  const pushSubscription = registration ? await readPushSubscription(registration) : 'unknown';
  const serviceWorkerConfigured = Boolean(serviceWorkerManifest) || Boolean(workerPayload);
  const descriptor = record(serviceWorkerManifest?.['descriptor']) ? serviceWorkerManifest['descriptor'] : undefined;
  const scriptFingerprint = stringValue(securityManifest?.['scriptFingerprint']) ?? stringValue(serviceWorkerManifest?.['scriptFingerprint']);
  const active = registration?.active;
  const status: PWAInspectorServiceWorkerStatus = typeof navigator === 'undefined' || !('serviceWorker' in navigator)
    ? 'unsupported'
    : !registration ? 'not-registered'
    : registration.waiting ? 'waiting'
    : registration.installing ? 'installing'
    : active ? 'activated'
    : 'not-registered';
  const updateState: PWAInspectorUpdateState = !registration ? 'unavailable' : registration.waiting ? 'waiting' : registration.installing ? 'updating' : 'current';
  const workerCaches = parseCacheGroups(workerPayload?.caches);
  const resources = parseResources(workerPayload?.resources);
  const diagnostics = parseDiagnostics(workerPayload?.diagnostics);
  const workerPrecache = workerPayload?.precache;
  const artifactPrecache = record(serviceWorkerManifest?.['precache']) ? serviceWorkerManifest['precache'] : undefined;
  const configuredPush = booleanValue(workerPayload?.push?.configured) ?? Boolean(serviceWorkerManifest?.['push']);
  const configuredNotifications = booleanValue(workerPayload?.notifications?.configured) ?? Boolean(serviceWorkerManifest?.['notifications']);
  const backgroundRecord = record(serviceWorkerManifest?.['background']) ? serviceWorkerManifest['background'] : undefined;
  const descriptorBackground = descriptor && record(descriptor['background']) ? descriptor['background'] : undefined;
  const configuredSync = booleanValue(workerPayload?.background?.sync) ?? Boolean(record(backgroundRecord?.['sync']) ? backgroundRecord?.['sync']?.['enabled'] : descriptorBackground?.['sync']);
  const configuredPeriodic = booleanValue(workerPayload?.background?.periodicSync) ?? Boolean(record(backgroundRecord?.['periodicSync']) ? backgroundRecord?.['periodicSync']?.['enabled'] : descriptorBackground?.['periodicSync']);
  const updateArtifact = record(serviceWorkerManifest?.['updates']) ? serviceWorkerManifest['updates'] : undefined;
  const managedBytes = numberValue(workerPayload?.storage?.managedBytes) ?? resources.reduce((sum, resource) => sum + resource.bytes, 0);
  const managedCaches = numberValue(workerPayload?.storage?.managedCaches) ?? workerCaches.filter((group) => group.entries > 0).length;
  const scope = stringValue(workerPayload?.scope) ?? stringValue(descriptor?.['scope']);
  const effectiveRevision = stringValue(workerPayload?.revision) ?? stringValue(serviceWorkerManifest?.['effectiveRevision']);
  const version = shortRevision(effectiveRevision);
  const configurationRevision = stringValue(workerPayload?.configurationRevision) ?? stringValue(descriptor?.['revision']);
  const updateStrategy = stringValue(workerPayload?.updateStrategy) ?? stringValue(updateArtifact?.['strategy']);
  const precacheRevision = stringValue(workerPrecache?.revision) ?? stringValue(artifactPrecache?.['revision']);
  return Object.freeze({
    version: 1,
    generatedAt: Date.now(),
    serviceWorker: Object.freeze({
      status,
      configured: serviceWorkerConfigured,
      ...(scope !== undefined ? { scope } : {}),
      ...(active?.scriptURL ? { scriptURL: active.scriptURL } : {}),
      ...(version !== undefined ? { version } : {}),
      ...(configurationRevision !== undefined ? { configurationRevision } : {}),
      ...(scriptFingerprint ? { scriptFingerprint, integrity: 'verified-artifact' as const } : { integrity: 'artifact-unavailable' as const })
    }),
    manifest,
    precache: Object.freeze({
      configured: Boolean(workerPrecache?.configured ?? artifactPrecache),
      resources: numberValue(workerPrecache?.resources) ?? numberValue(artifactPrecache?.['entryCount']) ?? 0,
      bytes: numberValue(workerPrecache?.bytes) ?? numberValue(artifactPrecache?.['totalBytes']) ?? 0,
      ...(precacheRevision !== undefined ? { revision: precacheRevision } : {})
    }),
    caches: Object.freeze(workerCaches),
    network: typeof navigator === 'undefined' ? 'unknown' : navigator.onLine ? 'online' : 'offline',
    update: Object.freeze({
      state: updateState,
      ...(updateStrategy !== undefined ? { strategy: updateStrategy } : {}),
      ...(effectiveRevision !== undefined ? { revision: effectiveRevision } : {})
    }),
    storage: Object.freeze({
      managedBytes,
      managedCaches,
      ...(storageEstimate.usage !== undefined ? { originUsageBytes: storageEstimate.usage } : {}),
      ...(storageEstimate.quota !== undefined ? { quotaBytes: storageEstimate.quota } : {})
    }),
    push: Object.freeze({ configured: configuredPush, subscription: configuredPush ? pushSubscription : 'none' }),
    notifications: Object.freeze({
      configured: configuredNotifications,
      permission: typeof Notification === 'undefined' ? 'unsupported' : Notification.permission
    }),
    background: Object.freeze({ sync: configuredSync, periodicSync: configuredPeriodic }),
    resources: Object.freeze(resources),
    diagnostics: Object.freeze(diagnostics),
    truncatedResources: Boolean(workerPayload?.truncatedResources)
  });
}

async function inspectWebManifest(fetcher: typeof globalThis.fetch | undefined): Promise<PWAInspectorSnapshot['manifest']> {
  if (typeof document === 'undefined') return Object.freeze({ configured: false, valid: false, installableMetadata: false, iconCount: 0 });
  const link = document.querySelector<HTMLLinkElement>('link[rel~="manifest"]');
  if (!link?.href) return Object.freeze({ configured: false, valid: false, installableMetadata: false, iconCount: 0 });
  if (typeof fetcher !== 'function') return Object.freeze({ configured: true, href: link.href, valid: false, installableMetadata: false, iconCount: 0 });
  try {
    const url = new URL(link.href, location.href);
    if (url.origin !== location.origin) return Object.freeze({ configured: true, href: link.href, valid: false, installableMetadata: false, iconCount: 0 });
    const response = await fetcher(url.href, { method: 'GET', headers: { accept: 'application/manifest+json, application/json' }, cache: 'no-store', credentials: 'same-origin', redirect: 'error' });
    if (!response.ok) return Object.freeze({ configured: true, href: url.pathname, valid: false, installableMetadata: false, iconCount: 0 });
    const value: unknown = await response.json();
    if (!record(value)) return Object.freeze({ configured: true, href: url.pathname, valid: false, installableMetadata: false, iconCount: 0 });
    const icons = Array.isArray(value['icons']) ? value['icons'].filter(record) : [];
    const name = stringValue(value['name']) ?? stringValue(value['short_name']);
    const startURL = stringValue(value['start_url']);
    const display = stringValue(value['display']);
    const displayOverride = Array.isArray(value['display_override']) && value['display_override'].some((entry) => typeof entry === 'string');
    return Object.freeze({ configured: true, href: url.pathname, valid: true, installableMetadata: Boolean(name && startURL && icons.length > 0 && (display || displayOverride)), ...(name ? { name } : {}), iconCount: icons.length });
  } catch {
    return Object.freeze({ configured: true, href: link.href, valid: false, installableMetadata: false, iconCount: 0 });
  }
}

async function resolveRegistration(): Promise<ServiceWorkerRegistration | undefined> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return undefined;
  try {
    const direct = await navigator.serviceWorker.getRegistration();
    if (direct) return direct;
    const registrations = await navigator.serviceWorker.getRegistrations();
    const href = typeof location === 'undefined' ? '' : location.href;
    return registrations.filter((candidate) => href.startsWith(candidate.scope)).sort((left, right) => right.scope.length - left.scope.length)[0];
  } catch { return undefined; }
}

async function inspectWorker(registration: ServiceWorkerRegistration): Promise<WorkerInspectorPayload | undefined> {
  const worker = registration.active ?? registration.waiting ?? registration.installing;
  if (!worker || typeof MessageChannel === 'undefined') return undefined;
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    let settled = false;
    const finish = (value?: WorkerInspectorPayload): void => { if (settled) return; settled = true; channel.port1.close(); resolve(value); };
    const timer = setTimeout(() => finish(), 1500);
    channel.port1.onmessage = (event: MessageEvent<unknown>) => {
      clearTimeout(timer);
      const value = event.data;
      finish(record(value) && value['vxPwa'] === 1 && value['type'] === 'devtools-inspect' && value['version'] === 1 ? value as unknown as WorkerInspectorPayload : undefined);
    };
    try { worker.postMessage({ vxPwa: 1, type: 'devtools-inspect' }, [channel.port2]); }
    catch { clearTimeout(timer); finish(); }
  });
}

async function readPushSubscription(registration: ServiceWorkerRegistration): Promise<'active' | 'none' | 'unknown'> {
  try {
    if (!('pushManager' in registration) || !registration.pushManager) return 'unknown';
    return await registration.pushManager.getSubscription() ? 'active' : 'none';
  } catch { return 'unknown'; }
}

async function readStorageEstimate(): Promise<{ usage?: number; quota?: number }> {
  try {
    if (typeof navigator === 'undefined' || !navigator.storage?.estimate) return {};
    const estimate = await navigator.storage.estimate();
    return {
      ...(Number.isFinite(estimate.usage) ? { usage: estimate.usage } : {}),
      ...(Number.isFinite(estimate.quota) ? { quota: estimate.quota } : {})
    };
  } catch { return {}; }
}

async function readJSON(url: string, fetcher: typeof globalThis.fetch | undefined): Promise<Record<string, unknown> | undefined> {
  if (typeof fetcher !== 'function') return undefined;
  try {
    const target = typeof location === 'undefined' ? url : new URL(url, location.href);
    if (target instanceof URL && typeof location !== 'undefined' && target.origin !== location.origin) return undefined;
    const response = await fetcher(target instanceof URL ? target.href : target, { method: 'GET', headers: { accept: 'application/json' }, cache: 'no-store', credentials: 'same-origin', redirect: 'error' });
    if (!response.ok) return undefined;
    const value: unknown = await response.json();
    return record(value) ? value : undefined;
  } catch { return undefined; }
}

function parseCacheGroups(value: unknown): PWAInspectorCacheGroup[] {
  if (!Array.isArray(value)) return [];
  const result: PWAInspectorCacheGroup[] = [];
  for (const item of value.slice(0, 32)) {
    if (!record(item)) continue;
    const resource = stringValue(item['resource']); const label = stringValue(item['label']); const strategy = stringValue(item['strategy']); const entries = numberValue(item['entries']); const bytes = numberValue(item['bytes']);
    if (!resource || !label || !strategy || entries === undefined || bytes === undefined) continue;
    const maxEntries = numberValue(item['maxEntries']);
    const maxBytes = numberValue(item['maxBytes']);
    const ttlSeconds = numberValue(item['ttlSeconds']);
    result.push(Object.freeze({ resource, label, strategy, entries, bytes, ...(maxEntries !== undefined ? { maxEntries } : {}), ...(maxBytes !== undefined ? { maxBytes } : {}), ...(ttlSeconds !== undefined ? { ttlSeconds } : {}) }));
  }
  return result;
}

function parseResources(value: unknown): PWAInspectorResource[] {
  if (!Array.isArray(value)) return [];
  const output: PWAInspectorResource[] = [];
  for (const item of value.slice(0, 512)) {
    if (!record(item)) continue;
    const id = stringValue(item['id']); const pathname = stringValue(item['pathname']); const cache = stringValue(item['cache']); const resource = stringValue(item['resource']); const strategy = stringValue(item['strategy']); const reason = stringValue(item['reason']); const source = stringValue(item['source']); const bytes = numberValue(item['bytes']);
    if (!id || !pathname || !cache || !['precache','runtime','page','offline-fallback'].includes(cache) || !resource || !strategy || !reason || !source || bytes === undefined) continue;
    const tags = Array.isArray(item['tags']) ? item['tags'].filter((tag): tag is string => typeof tag === 'string').slice(0, 64) : undefined;
    const url = stringValue(item['url']);
    const revision = stringValue(item['revision']);
    const storedAt = numberValue(item['storedAt']);
    const invalidatedAt = numberValue(item['invalidatedAt']);
    output.push(Object.freeze({ id, pathname, cache: cache as PWAInspectorResource['cache'], resource, strategy, reason, source, bytes, ...(url !== undefined ? { url } : {}), ...(revision !== undefined ? { revision } : {}), ...(storedAt !== undefined ? { storedAt } : {}), ...(typeof item['stale'] === 'boolean' ? { stale: item['stale'] } : {}), ...(invalidatedAt !== undefined ? { invalidatedAt } : {}), ...(tags ? { tags: Object.freeze(tags) } : {}) }));
  }
  return output;
}

function parseDiagnostics(value: unknown): PWAInspectorDiagnostic[] {
  if (!Array.isArray(value)) return [];
  const output: PWAInspectorDiagnostic[] = [];
  for (const item of value.slice(-100)) {
    if (!record(item)) continue;
    const code = stringValue(item['code']); const severity = stringValue(item['severity']);
    if (!code || !severity || !['info','warning','error'].includes(severity)) continue;
    const timestamp = numberValue(item['timestamp']);
    const pathname = stringValue(item['pathname']);
    const resource = stringValue(item['resource']);
    const reason = stringValue(item['reason']);
    output.push(Object.freeze({ code, severity: severity as PWAInspectorDiagnostic['severity'], ...(timestamp !== undefined ? { timestamp } : {}), ...(pathname !== undefined ? { pathname } : {}), ...(resource !== undefined ? { resource } : {}), ...(reason !== undefined ? { reason } : {}) }));
  }
  return output;
}

function record(value: unknown): value is Record<string, unknown> { return Boolean(value) && typeof value === 'object' && !Array.isArray(value); }
function stringValue(value: unknown): string | undefined { return typeof value === 'string' && value.length > 0 ? value : undefined; }
function numberValue(value: unknown): number | undefined { return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined; }
function booleanValue(value: unknown): boolean | undefined { return typeof value === 'boolean' ? value : undefined; }
function shortRevision(value: string | undefined): string | undefined { return value?.replace(/^sha256:/, '').slice(0, 12); }
function clampInterval(value: number): number { if (!Number.isFinite(value)) return 2000; if (value <= 0) return 0; return Math.max(500, Math.min(30_000, Math.floor(value))); }
