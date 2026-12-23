import { settledWorkerRegistration } from './worker-ready.js';
export type PWABackgroundCapabilityState = 'unknown' | 'available' | 'unsupported' | 'disabled';
export type PWABackgroundPeriodicPermission = 'granted' | 'denied' | 'prompt' | 'unsupported';
export type PWABackgroundFallback = 'foreground';
export type PWABackgroundKind = 'sync' | 'periodic-sync';
export type PWABackgroundOutcomeMode = 'background' | 'foreground-fallback';
export type PWABackgroundFallbackReason = 'unsupported' | 'registration-failed';

export interface PWABackgroundTask {
  /** Stable application identifier. It is encoded into the browser tag but never trusted as authorization. */
  id: string;
  /** Same-origin root-relative backend endpoint invoked with POST and no application payload. */
  endpoint: string;
}

export interface PWAPeriodicBackgroundTask extends PWABackgroundTask {
  /** Browser hint only. P9 never promises this cadence. */
  minIntervalMs: number;
}

export interface PWABackgroundCapabilitySnapshot {
  state: PWABackgroundCapabilityState;
  configured: boolean;
  supported: boolean;
}

export interface PWABackgroundSnapshot {
  sync: PWABackgroundCapabilitySnapshot;
  periodicSync: PWABackgroundCapabilitySnapshot & Readonly<{ permission: PWABackgroundPeriodicPermission }>;
}

export interface PWABackgroundRegistrationOutcome {
  kind: PWABackgroundKind;
  task: PWABackgroundTask;
  mode: PWABackgroundOutcomeMode;
  tag: string;
  fallback: PWABackgroundFallback;
  reason?: PWABackgroundFallbackReason;
  responseStatus?: number;
}

export interface PWABackgroundController {
  readonly sync: PWABackgroundCapabilitySnapshot;
  readonly periodicSync: PWABackgroundCapabilitySnapshot & Readonly<{ permission: PWABackgroundPeriodicPermission }>;
  snapshot(): PWABackgroundSnapshot;
  refresh(): Promise<PWABackgroundSnapshot>;
  registerSync(task: PWABackgroundTask): Promise<PWABackgroundRegistrationOutcome>;
  registerPeriodicSync(task: PWAPeriodicBackgroundTask): Promise<PWABackgroundRegistrationOutcome>;
  unregisterPeriodicSync(id: string): Promise<boolean>;
  getSyncTags(): Promise<readonly string[]>;
  getPeriodicSyncTags(): Promise<readonly string[]>;
}

export type PWABackgroundWorkerEvent =
  | Readonly<{ type: 'sync'; id: string; endpoint: string; ok: boolean; status: number | null }>
  | Readonly<{ type: 'periodic-sync'; id: string; endpoint: string; ok: boolean; status: number | null }>;

type SyncManagerLike = { register(tag: string): Promise<void>; getTags?(): Promise<readonly string[]> };
type PeriodicSyncManagerLike = { register(tag: string, options: { minInterval: number }): Promise<void>; unregister(tag: string): Promise<void>; getTags?(): Promise<readonly string[]> };
type WorkerLike = { postMessage(message: unknown, transfer?: readonly unknown[]): void };
type RegistrationLike = { active?: WorkerLike | null; waiting?: WorkerLike | null; installing?: WorkerLike | null; sync?: SyncManagerLike; periodicSync?: PeriodicSyncManagerLike };
type ServiceWorkerContainerLike = { ready: Promise<RegistrationLike>; addEventListener?(type: string, listener: (event: unknown) => void): void; removeEventListener?(type: string, listener: (event: unknown) => void): void };
type PermissionStatusLike = { state?: string };
type PermissionsLike = { query?(descriptor: Record<string, unknown>): Promise<PermissionStatusLike> };
type ResponseLike = { ok: boolean; status: number };
type BrowserLike = {
  isSecureContext?: boolean;
  navigator?: { serviceWorker?: ServiceWorkerContainerLike; permissions?: PermissionsLike };
  fetch?: (input: string, init?: Record<string, unknown>) => Promise<ResponseLike>;
  MessageChannel?: new () => { port1: { onmessage: ((event: { data?: unknown }) => void) | null; close?(): void }; port2: unknown };
  setTimeout?: (handler: () => void, timeout: number) => unknown;
  clearTimeout?: (handle: unknown) => void;
};

type BackgroundStatus = Readonly<{ known: boolean; sync: boolean; periodicSync: boolean }>;

const SYNC_PREFIX = 'vx:pwa:bg:sync:';
const PERIODIC_PREFIX = 'vx:pwa:bg:periodic:';
const MAX_TAG_BYTES = 1024;
const MIN_PERIODIC_INTERVAL_MS = 60_000;
const MAX_PERIODIC_INTERVAL_MS = 30 * 24 * 60 * 60 * 1000;

export function createPWABackgroundController(): PWABackgroundController {
  let current = initialSnapshot();
  const commit = (next: PWABackgroundSnapshot): PWABackgroundSnapshot => (current = freezeSnapshot(next));
  const refresh = async (): Promise<PWABackgroundSnapshot> => {
    const registration = await readyRegistration();
    if (!registration) return commit(unsupportedSnapshot());
    const configured = await readBackgroundStatus(registration);
    if (!configured.known) return commit(unsupportedSnapshot());
    const periodicPermission = configured.periodicSync ? await readPeriodicPermission() : 'unsupported';
    return commit({
      sync: capability(configured.sync, !!registration.sync?.register),
      periodicSync: Object.freeze({ ...capability(configured.periodicSync, !!registration.periodicSync?.register), permission: periodicPermission })
    });
  };

  return Object.freeze({
    get sync() { return current.sync; },
    get periodicSync() { return current.periodicSync; },
    snapshot() { return current; },
    refresh,
    async registerSync(task: PWABackgroundTask) {
      const normalized = normalizeTask(task);
      const registration = await requireRegistration();
      const configured = await readBackgroundStatus(registration);
      if (!configured.known) throw namedError('NotSupportedError', 'VX PWA Background Sync could not verify an active P9 Service Worker capability contract.');
      if (!configured.sync) throw namedError('InvalidStateError', 'VX PWA Background Sync is not enabled in pwa({ background: { sync: ... } }).');
      const tag = encodeTaskTag('sync', normalized);
      if (registration.sync?.register) {
        try {
          await registration.sync.register(tag);
          await refresh();
          return freezeOutcome({ kind: 'sync', task: normalized, mode: 'background', tag, fallback: 'foreground' });
        } catch {
          return foregroundFallback('sync', normalized, tag, 'registration-failed');
        }
      }
      await refresh();
      return foregroundFallback('sync', normalized, tag, 'unsupported');
    },
    async registerPeriodicSync(task: PWAPeriodicBackgroundTask) {
      const normalized = normalizePeriodicTask(task);
      const registration = await requireRegistration();
      const configured = await readBackgroundStatus(registration);
      if (!configured.known) throw namedError('NotSupportedError', 'VX PWA Periodic Background Sync could not verify an active P9 Service Worker capability contract.');
      if (!configured.periodicSync) throw namedError('InvalidStateError', 'VX PWA Periodic Background Sync is not enabled in pwa({ background: { periodicSync: ... } }).');
      const tag = encodeTaskTag('periodic-sync', normalized);
      const permission = await readPeriodicPermission();
      if (registration.periodicSync?.register && permission !== 'denied') {
        try {
          await registration.periodicSync.register(tag, { minInterval: normalized.minIntervalMs });
          await refresh();
          return freezeOutcome({ kind: 'periodic-sync', task: normalized, mode: 'background', tag, fallback: 'foreground' });
        } catch {
          return foregroundFallback('periodic-sync', normalized, tag, 'registration-failed');
        }
      }
      await refresh();
      return foregroundFallback('periodic-sync', normalized, tag, 'unsupported');
    },
    async unregisterPeriodicSync(id: string) {
      const normalizedId = normalizeId(id);
      const registration = await requireRegistration();
      const configured = await readBackgroundStatus(registration);
      if (!configured.known || !configured.periodicSync) return false;
      const manager = registration.periodicSync;
      if (!manager?.unregister || !manager.getTags) return false;
      const tags = await manager.getTags();
      const matches = tags.filter((tag) => decodeTaskTag(tag)?.kind === 'periodic-sync' && decodeTaskTag(tag)?.task.id === normalizedId);
      for (const tag of matches) await manager.unregister(tag);
      return matches.length > 0;
    },
    async getSyncTags() {
      const registration = await readyRegistration();
      const tags = await registration?.sync?.getTags?.() ?? [];
      return Object.freeze(tags.map(decodeTaskTag).filter((item): item is DecodedTaskTag => item?.kind === 'sync').map((item) => item.task.id).sort());
    },
    async getPeriodicSyncTags() {
      const registration = await readyRegistration();
      const tags = await registration?.periodicSync?.getTags?.() ?? [];
      return Object.freeze(tags.map(decodeTaskTag).filter((item): item is DecodedTaskTag => item?.kind === 'periodic-sync').map((item) => item.task.id).sort());
    }
  });
}

/** Listens only to framework-owned worker result messages. It never treats messages as authorization. */
export function onPWABackgroundEvent(listener: (event: PWABackgroundWorkerEvent) => void): () => void {
  if (typeof listener !== 'function') throw new TypeError('VX PWA Background listener must be a function.');
  const browser = getBrowser();
  const container = browser?.navigator?.serviceWorker;
  if (!container?.addEventListener) return () => {};
  const handler = (event: unknown) => {
    const data = record((event as { data?: unknown })?.data) ? (event as { data: Record<string, unknown> }).data : undefined;
    if (!data || data['vxPwa'] !== 1 || data['type'] !== 'background-result') return;
    const kind = data['kind'];
    if (kind !== 'sync' && kind !== 'periodic-sync') return;
    const id = safeIncomingId(data['id']);
    const endpoint = safeIncomingEndpoint(data['endpoint']);
    const ok = data['ok'];
    const status = data['status'];
    if (!id || !endpoint || typeof ok !== 'boolean' || !(status === null || (typeof status === 'number' && Number.isSafeInteger(status) && status >= 0 && status <= 599))) return;
    listener(Object.freeze({ type: kind, id, endpoint, ok, status }) as PWABackgroundWorkerEvent);
  };
  container.addEventListener('message', handler);
  return () => container.removeEventListener?.('message', handler);
}

interface DecodedTaskTag { kind: PWABackgroundKind; task: PWABackgroundTask }

async function foregroundFallback(kind: PWABackgroundKind, task: PWABackgroundTask, tag: string, reason: PWABackgroundFallbackReason): Promise<PWABackgroundRegistrationOutcome> {
  const response = await runForegroundTask(kind, task);
  return freezeOutcome({ kind, task, mode: 'foreground-fallback', tag, fallback: 'foreground', reason, responseStatus: response.status });
}

async function runForegroundTask(kind: PWABackgroundKind, task: PWABackgroundTask): Promise<ResponseLike> {
  const browser = getBrowser();
  if (!browser?.fetch) throw namedError('NotSupportedError', 'VX PWA foreground fallback requires a browser fetch implementation.');
  const response = await browser.fetch(task.endpoint, {
    method: 'POST',
    credentials: 'same-origin',
    cache: 'no-store',
    redirect: 'error',
    headers: Object.freeze({ 'Accept': 'application/json', 'X-VX-PWA-Background': kind, 'X-VX-PWA-Task': task.id })
  });
  if (!response?.ok) throw namedError('NetworkError', `VX PWA foreground fallback '${task.id}' failed with HTTP ${String(response?.status ?? 'unknown')}.`);
  return response;
}

function capability(configured: boolean, supported: boolean): PWABackgroundCapabilitySnapshot {
  if (!configured) return Object.freeze({ state: 'disabled', configured: false, supported: false });
  return Object.freeze({ state: supported ? 'available' : 'unsupported', configured: true, supported });
}

function initialSnapshot(): PWABackgroundSnapshot {
  if (!preliminarySupport()) return unsupportedSnapshot();
  return freezeSnapshot({
    sync: { state: 'unknown', configured: false, supported: false },
    periodicSync: { state: 'unknown', configured: false, supported: false, permission: 'unsupported' }
  });
}

function unsupportedSnapshot(): PWABackgroundSnapshot {
  return freezeSnapshot({
    sync: { state: 'unsupported', configured: false, supported: false },
    periodicSync: { state: 'unsupported', configured: false, supported: false, permission: 'unsupported' }
  });
}

function freezeSnapshot(value: PWABackgroundSnapshot): PWABackgroundSnapshot {
  return Object.freeze({ sync: Object.freeze({ ...value.sync }), periodicSync: Object.freeze({ ...value.periodicSync }) });
}
function freezeOutcome(value: PWABackgroundRegistrationOutcome): PWABackgroundRegistrationOutcome { return Object.freeze({ ...value, task: Object.freeze({ ...value.task }) }); }

async function requireRegistration(): Promise<RegistrationLike> {
  const registration = await readyRegistration();
  if (!registration) throw namedError('NotSupportedError', 'VX PWA Background requires a secure browser context with an active Service Worker.');
  return registration;
}

async function readyRegistration(): Promise<RegistrationLike | undefined> {
  const browser = getBrowser();
  if (!browser || browser.isSecureContext !== true) return undefined;
  const container = browser.navigator?.serviceWorker;
  if (!container?.ready) return undefined;
  return settledWorkerRegistration(container);
}

async function readBackgroundStatus(registration: RegistrationLike): Promise<BackgroundStatus> {
  const worker = registration.active ?? registration.waiting ?? registration.installing;
  const browser = getBrowser();
  const MessageChannelCtor = browser?.MessageChannel;
  if (!worker || !MessageChannelCtor || !browser?.setTimeout || !browser?.clearTimeout) return Object.freeze({ known: false, sync: false, periodicSync: false });
  return await new Promise<BackgroundStatus>((resolve) => {
    const channel = new MessageChannelCtor();
    let settled = false;
    const finish = (value: BackgroundStatus) => { if (settled) return; settled = true; browser.clearTimeout!(timer); channel.port1.close?.(); resolve(Object.freeze(value)); };
    const timer = browser.setTimeout!(() => finish({ known: false, sync: false, periodicSync: false }), 750);
    channel.port1.onmessage = (event) => {
      const data = record(event.data) ? event.data : undefined;
      if (!data || data['vxPwa'] !== 1 || data['type'] !== 'status') { finish({ known: false, sync: false, periodicSync: false }); return; }
      const background = record(data['background']) ? data['background'] : undefined;
      finish({ known: true, sync: background?.['sync'] === true, periodicSync: background?.['periodicSync'] === true });
    };
    try { worker.postMessage({ vxPwa: 1, type: 'status' }, [channel.port2]); } catch { finish({ known: false, sync: false, periodicSync: false }); }
  });
}

async function readPeriodicPermission(): Promise<PWABackgroundPeriodicPermission> {
  const browser = getBrowser();
  const query = browser?.navigator?.permissions?.query;
  if (!query) return 'unsupported';
  try {
    const result = await query.call(browser.navigator!.permissions, { name: 'periodic-background-sync' });
    return result?.state === 'granted' || result?.state === 'denied' || result?.state === 'prompt' ? result.state : 'unsupported';
  } catch { return 'unsupported'; }
}

function normalizeTask(value: PWABackgroundTask): Readonly<PWABackgroundTask> {
  if (!record(value)) throw new TypeError('VX PWA background task must be an object.');
  return Object.freeze({ id: normalizeId(value['id']), endpoint: normalizeEndpoint(value['endpoint']) });
}
function normalizePeriodicTask(value: PWAPeriodicBackgroundTask): Readonly<PWAPeriodicBackgroundTask> {
  const task = normalizeTask(value);
  const minIntervalMs = value.minIntervalMs;
  if (!Number.isSafeInteger(minIntervalMs) || minIntervalMs < MIN_PERIODIC_INTERVAL_MS || minIntervalMs > MAX_PERIODIC_INTERVAL_MS) throw new TypeError(`VX PWA periodic minIntervalMs must be an integer between ${MIN_PERIODIC_INTERVAL_MS} and ${MAX_PERIODIC_INTERVAL_MS}.`);
  return Object.freeze({ ...task, minIntervalMs });
}
function normalizeId(value: unknown): string {
  if (typeof value !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$/.test(value) || ['__proto__', 'prototype', 'constructor'].includes(value)) throw new TypeError('VX PWA background task id must be 1-64 safe ASCII identifier characters.');
  return value;
}
function normalizeEndpoint(value: unknown): string {
  if (typeof value !== 'string' || value.length === 0 || value.length > 1024 || !/^[!-~]+$/.test(value) || !value.startsWith('/') || value.startsWith('//') || value.includes('\\') || value.includes('\0') || /[\r\n#]/.test(value) || value.split('?', 1)[0]!.split('/').some((segment) => segment === '..')) throw new TypeError('VX PWA background endpoint must be a safe ASCII same-origin root-relative URL without fragments, raw spaces or traversal.');
  return value;
}
function safeIncomingId(value: unknown): string | undefined { try { return normalizeId(value); } catch { return undefined; } }
function safeIncomingEndpoint(value: unknown): string | undefined { try { return normalizeEndpoint(value); } catch { return undefined; } }

function encodeTaskTag(kind: PWABackgroundKind, task: PWABackgroundTask): string {
  const payload = JSON.stringify({ v: 1, id: task.id, endpoint: task.endpoint });
  const tag = `${kind === 'sync' ? SYNC_PREFIX : PERIODIC_PREFIX}${base64urlEncode(payload)}`;
  if (tag.length > MAX_TAG_BYTES) throw new TypeError(`VX PWA background task tag exceeds ${MAX_TAG_BYTES} bytes.`);
  return tag;
}
function decodeTaskTag(tag: unknown): DecodedTaskTag | undefined {
  if (typeof tag !== 'string') return undefined;
  const kind: PWABackgroundKind | undefined = tag.startsWith(SYNC_PREFIX) ? 'sync' : tag.startsWith(PERIODIC_PREFIX) ? 'periodic-sync' : undefined;
  if (!kind) return undefined;
  const encoded = tag.slice(kind === 'sync' ? SYNC_PREFIX.length : PERIODIC_PREFIX.length);
  try {
    const value = JSON.parse(base64urlDecode(encoded)) as unknown;
    if (!record(value) || value['v'] !== 1) return undefined;
    return { kind, task: normalizeTask({ id: String(value['id'] ?? ''), endpoint: String(value['endpoint'] ?? '') }) };
  } catch { return undefined; }
}
function base64urlEncode(value: string): string {
  // eslint-disable-next-line no-control-regex
  if (!/^[\x00-\x7F]*$/.test(value)) throw new TypeError('VX PWA background task encoding requires ASCII input.');
  return globalBtoa(value).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}
function base64urlDecode(value: string): string {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) throw new TypeError('invalid base64url');
  const padded = value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - value.length % 4) % 4);
  const decoded = globalAtob(padded);
  // eslint-disable-next-line no-control-regex
  if (!/^[\x00-\x7F]*$/.test(decoded)) throw new TypeError('invalid non-ASCII task payload');
  return decoded;
}
function globalBtoa(value: string): string { const fn = (globalThis as unknown as { btoa?: (input: string) => string }).btoa; if (!fn) throw namedError('NotSupportedError', 'VX PWA background tagging requires base64 support.'); return fn(value); }
function globalAtob(value: string): string { const fn = (globalThis as unknown as { atob?: (input: string) => string }).atob; if (!fn) throw namedError('NotSupportedError', 'VX PWA background tagging requires base64 support.'); return fn(value); }
function getBrowser(): BrowserLike | undefined { return (globalThis as unknown as { window?: BrowserLike }).window; }
function preliminarySupport(): boolean { const browser = getBrowser(); return !!browser && browser.isSecureContext === true && !!browser.navigator?.serviceWorker; }
function record(value: unknown): value is Record<string, unknown> { return !!value && typeof value === 'object' && !Array.isArray(value); }
function namedError(name: string, message: string): Error { const error = new Error(message); error.name = name; return error; }
