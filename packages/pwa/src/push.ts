import { settledWorkerRegistration } from './worker-ready.js';
import { sha256Hex } from './sha256.js';

export type PWAPushPermission = 'granted' | 'denied' | 'prompt' | 'unsupported';
export type PWAPushRotation = 'none' | 'created' | 'rotated' | 'expired' | 'removed';

export interface PWAPushSubscriptionKeys {
  p256dh: string | null;
  auth: string | null;
}

/** Portable application-server record. VX validates and serializes it but never sends a push message. */
export interface PWAPushSubscriptionRecord {
  schema: 'vx.pwa.push-subscription';
  version: 1;
  id: string;
  endpoint: string;
  expirationTime: number | null;
  expired: boolean;
  keys: PWAPushSubscriptionKeys;
  options: Readonly<{
    userVisibleOnly: true;
    applicationServerKey: string | null;
  }>;
}

export interface PWAPushSnapshot {
  supported: boolean;
  permission: PWAPushPermission;
  subscription: PWAPushSubscriptionRecord | null;
  endpoint: string | null;
  expirationTime: number | null;
  expired: boolean;
  rotation: PWAPushRotation;
}

export interface PWAPushSubscribeOptions {
  /** Public application-server key (commonly VAPID), encoded as base64url or raw bytes. */
  applicationServerKey: string | Uint8Array;
  /** VX P8 deliberately supports only user-visible push subscriptions. */
  userVisibleOnly?: true;
}

export interface PWAPushController {
  readonly supported: boolean;
  readonly permission: PWAPushPermission;
  readonly subscription: PWAPushSubscriptionRecord | null;
  readonly endpoint: string | null;
  readonly expirationTime: number | null;
  readonly expired: boolean;
  readonly rotation: PWAPushRotation;
  snapshot(): PWAPushSnapshot;
  refresh(options?: Partial<Pick<PWAPushSubscribeOptions, 'applicationServerKey'>>): Promise<PWAPushSnapshot>;
  subscribe(options: PWAPushSubscribeOptions): Promise<PWAPushSubscriptionRecord>;
  unsubscribe(): Promise<boolean>;
  subscribeState(listener: (snapshot: PWAPushSnapshot) => void): () => void;
}

export interface PWAPushServerReconciliation {
  state: PWAPushRotation;
  previous: PWAPushSubscriptionRecord | null;
  current: PWAPushSubscriptionRecord | null;
  /** Endpoint IDs the application backend should retire after persisting current. */
  retire: readonly string[];
}

export interface PWAPushSubscriptionChangeHint {
  endpoint: string | null;
  expirationTime: number | null;
}

export type PWAPushWorkerEvent =
  | Readonly<{ type: 'push'; data?: string; displayed: boolean; oversize: boolean }>
  | Readonly<{ type: 'subscription-change'; oldSubscription: PWAPushSubscriptionChangeHint | null; newSubscription: PWAPushSubscriptionChangeHint | null }>;

type PushManagerLike = {
  getSubscription(): Promise<PushSubscriptionLike | null>;
  subscribe(options?: { userVisibleOnly?: boolean; applicationServerKey?: Uint8Array }): Promise<PushSubscriptionLike>;
  permissionState?(options?: { userVisibleOnly?: boolean; applicationServerKey?: Uint8Array }): Promise<'granted' | 'denied' | 'prompt'>;
};
type PushSubscriptionLike = {
  endpoint: string;
  expirationTime?: number | null;
  options?: { userVisibleOnly?: boolean; applicationServerKey?: ArrayBuffer | ArrayBufferView | null };
  getKey?(name: 'p256dh' | 'auth'): ArrayBuffer | null;
  unsubscribe(): Promise<boolean>;
};
type ServiceWorkerRegistrationLike = { pushManager?: PushManagerLike };
type ServiceWorkerContainerLike = { ready: Promise<ServiceWorkerRegistrationLike>; addEventListener?(type: string, listener: (event: unknown) => void): void; removeEventListener?(type: string, listener: (event: unknown) => void): void };
type BrowserLike = { isSecureContext?: boolean; PushManager?: unknown; navigator?: { serviceWorker?: ServiceWorkerContainerLike } };

const MAX_ENDPOINT_LENGTH = 8192;
const MAX_KEY_LENGTH = 4096;

export function createPWAPushController(): PWAPushController {
  const listeners = new Set<(snapshot: PWAPushSnapshot) => void>();
  let current = freezeSnapshot({ supported: preliminarySupport(), permission: preliminarySupport() ? 'prompt' : 'unsupported', subscription: null, rotation: 'none' });

  const commit = (next: PWAPushSnapshot): PWAPushSnapshot => {
    if (!sameSnapshot(current, next)) {
      current = freezeSnapshot(next);
      for (const listener of listeners) listener(current);
    }
    return current;
  };

  return Object.freeze({
    get supported() { return current.supported; },
    get permission() { return current.permission; },
    get subscription() { return current.subscription; },
    get endpoint() { return current.endpoint; },
    get expirationTime() { return current.expirationTime; },
    get expired() { return current.expired; },
    get rotation() { return current.rotation; },
    snapshot() { return current; },
    async refresh(options: Partial<Pick<PWAPushSubscribeOptions, 'applicationServerKey'>> = {}) {
      const registration = await readyRegistration();
      const manager = registration?.pushManager;
      if (!manager) return commit(unsupportedSnapshot());
      const applicationServerKey = options.applicationServerKey === undefined ? undefined : normalizeApplicationServerKey(options.applicationServerKey);
      const permission = await readPermission(manager, applicationServerKey);
      const raw = await manager.getSubscription();
      const subscription = raw ? snapshotPushSubscription(raw) : null;
      const rotation = reconcilePWAPushSubscriptions(current.subscription, subscription).state;
      return commit(snapshotFrom(subscription, permission, rotation));
    },
    async subscribe(options: PWAPushSubscribeOptions) {
      if (!options || options.userVisibleOnly === (false as never)) throw new TypeError('VX PWA Push supports only userVisibleOnly:true subscriptions.');
      const key = normalizeApplicationServerKey(options.applicationServerKey);
      const registration = await readyRegistration();
      const manager = registration?.pushManager;
      if (!manager) throw unsupportedError('PushManager');
      const previous = await manager.getSubscription();
      if (previous) {
        const existingKey = snapshotPushSubscription(previous).options.applicationServerKey;
        const requestedKey = base64url(key);
        if (existingKey !== null && existingKey !== requestedKey) throw namedError('InvalidStateError', 'VX PWA Push already has a subscription bound to a different applicationServerKey. Unsubscribe explicitly before changing server keys.');
      }
      const raw = previous ?? await manager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
      const subscription = snapshotPushSubscription(raw);
      const permission = await readPermission(manager, key);
      const rotation = reconcilePWAPushSubscriptions(current.subscription, subscription).state;
      commit(snapshotFrom(subscription, permission, rotation === 'none' ? (current.subscription ? 'none' : 'created') : rotation));
      return subscription;
    },
    async unsubscribe() {
      const registration = await readyRegistration();
      const manager = registration?.pushManager;
      if (!manager) return false;
      const raw = await manager.getSubscription();
      if (!raw) {
        commit(snapshotFrom(null, await readPermission(manager), current.subscription ? 'removed' : 'none'));
        return false;
      }
      const result = await raw.unsubscribe();
      if (result) commit(snapshotFrom(null, await readPermission(manager), 'removed'));
      return result;
    },
    subscribeState(listener: (snapshot: PWAPushSnapshot) => void) {
      if (typeof listener !== 'function') throw new TypeError('VX PWA Push listener must be a function.');
      listeners.add(listener);
      listener(current);
      return () => listeners.delete(listener);
    }
  });
}

/** Converts the browser PushSubscription into the exact record an application backend can persist. */
export function snapshotPushSubscription(subscription: unknown, now = Date.now()): PWAPushSubscriptionRecord {
  if (!subscription || typeof subscription !== 'object') throw new TypeError('VX PWA PushSubscription must be an object.');
  const value = subscription as PushSubscriptionLike;
  if (typeof value.endpoint !== 'string' || value.endpoint.length === 0 || value.endpoint.length > MAX_ENDPOINT_LENGTH) throw new TypeError('VX PWA PushSubscription endpoint is invalid.');
  let endpoint: URL;
  try { endpoint = new URL(value.endpoint); } catch { throw new TypeError('VX PWA PushSubscription endpoint must be an absolute URL.'); }
  if (endpoint.protocol !== 'https:') throw new TypeError('VX PWA PushSubscription endpoint must use HTTPS.');
  const expirationTime = value.expirationTime == null ? null : finiteTimestamp(value.expirationTime, 'expirationTime');
  const p256dh = keyFromSubscription(value, 'p256dh');
  const auth = keyFromSubscription(value, 'auth');
  const applicationServerKey = arrayBufferValue(value.options?.applicationServerKey);
  const record = {
    schema: 'vx.pwa.push-subscription' as const,
    version: 1 as const,
    id: `sha256:${sha256Hex(`${value.endpoint}\n${p256dh ?? ''}\n${auth ?? ''}`)}`,
    endpoint: value.endpoint,
    expirationTime,
    expired: expirationTime !== null && expirationTime <= now,
    keys: Object.freeze({ p256dh, auth }),
    options: Object.freeze({ userVisibleOnly: true as const, applicationServerKey: applicationServerKey ? base64url(applicationServerKey) : null })
  };
  return Object.freeze(record);
}

/** Strictly validates untrusted JSON before an application server stores or reconciles it. */
export function parsePWAPushSubscriptionRecord(input: unknown, now = Date.now()): PWAPushSubscriptionRecord {
  if (!record(input) || input['schema'] !== 'vx.pwa.push-subscription' || input['version'] !== 1) throw new TypeError('VX PWA Push subscription record has an unsupported schema.');
  const endpoint = input['endpoint'];
  if (typeof endpoint !== 'string' || endpoint.length === 0 || endpoint.length > MAX_ENDPOINT_LENGTH) throw new TypeError('VX PWA Push subscription endpoint is invalid.');
  let parsed: URL;
  try { parsed = new URL(endpoint); } catch { throw new TypeError('VX PWA Push subscription endpoint must be an absolute URL.'); }
  if (parsed.protocol !== 'https:') throw new TypeError('VX PWA Push subscription endpoint must use HTTPS.');
  const expirationTime = input['expirationTime'] === null ? null : finiteTimestamp(input['expirationTime'], 'expirationTime');
  const keys = input['keys'];
  const options = input['options'];
  if (!record(keys) || !record(options)) throw new TypeError('VX PWA Push subscription keys/options are invalid.');
  const p256dh = nullableBase64url(keys['p256dh'], 'keys.p256dh');
  const auth = nullableBase64url(keys['auth'], 'keys.auth');
  const applicationServerKey = nullableBase64url(options['applicationServerKey'], 'options.applicationServerKey');
  if (options['userVisibleOnly'] !== true) throw new TypeError('VX PWA Push subscription must be userVisibleOnly:true.');
  const expectedId = `sha256:${sha256Hex(`${endpoint}\n${p256dh ?? ''}\n${auth ?? ''}`)}`;
  if (input['id'] !== expectedId) throw new TypeError('VX PWA Push subscription id does not match its endpoint/key material.');
  return Object.freeze({
    schema: 'vx.pwa.push-subscription', version: 1, id: expectedId, endpoint, expirationTime,
    expired: expirationTime !== null && expirationTime <= now,
    keys: Object.freeze({ p256dh, auth }), options: Object.freeze({ userVisibleOnly: true, applicationServerKey })
  });
}

export function serializePWAPushSubscriptionRecord(recordValue: PWAPushSubscriptionRecord): string {
  const validated = parsePWAPushSubscriptionRecord(recordValue);
  return `${JSON.stringify(validated)}\n`;
}

/** Pure server-side lifecycle helper. Persist current first, then retire the returned old IDs. */
export function reconcilePWAPushSubscriptions(
  previousValue: PWAPushSubscriptionRecord | null | undefined,
  currentValue: PWAPushSubscriptionRecord | null | undefined,
  now = Date.now()
): PWAPushServerReconciliation {
  const previous = previousValue ? parsePWAPushSubscriptionRecord(previousValue, now) : null;
  const current = currentValue ? parsePWAPushSubscriptionRecord(currentValue, now) : null;
  let state: PWAPushRotation = 'none';
  if (!previous && current) state = current.expired ? 'expired' : 'created';
  else if (previous && !current) state = previous.expired ? 'expired' : 'removed';
  else if (current?.expired) state = 'expired';
  else if (previous && current && previous.id !== current.id) state = 'rotated';
  return Object.freeze({ state, previous, current, retire: Object.freeze(previous && (!current || previous.id !== current.id) ? [previous.id] : []) });
}

/** Observes framework-owned Service Worker P8 push events. This never subscribes or requests permission. */
export function onPWAPushEvent(listener: (event: PWAPushWorkerEvent) => void): () => void {
  if (typeof listener !== 'function') throw new TypeError('VX PWA Push event listener must be a function.');
  const container = serviceWorkerContainer();
  if (!container?.addEventListener || !container.removeEventListener) return () => {};
  const handler = (event: unknown) => {
    const data = record(event) ? event['data'] : undefined;
    if (!record(data) || data['vxPwa'] !== 1) return;
    if (data['type'] === 'push') {
      listener(Object.freeze({
        type: 'push',
        ...(typeof data['data'] === 'string' ? { data: data['data'] } : {}),
        displayed: data['displayed'] === true,
        oversize: data['oversize'] === true
      }));
    } else if (data['type'] === 'push-subscription-change') {
      listener(Object.freeze({
        type: 'subscription-change',
        oldSubscription: safeWorkerHint(data['oldSubscription']),
        newSubscription: safeWorkerHint(data['newSubscription'])
      }));
    }
  };
  container.addEventListener('message', handler);
  return () => container.removeEventListener?.('message', handler);
}

function snapshotFrom(subscription: PWAPushSubscriptionRecord | null, permission: PWAPushPermission, rotation: PWAPushRotation): PWAPushSnapshot {
  return freezeSnapshot({ supported: true, permission, subscription, rotation });
}
function unsupportedSnapshot(): PWAPushSnapshot { return freezeSnapshot({ supported: false, permission: 'unsupported', subscription: null, rotation: 'none' }); }
function freezeSnapshot(input: { supported: boolean; permission: PWAPushPermission; subscription: PWAPushSubscriptionRecord | null; rotation: PWAPushRotation }): PWAPushSnapshot {
  return Object.freeze({ supported: input.supported, permission: input.permission, subscription: input.subscription, endpoint: input.subscription?.endpoint ?? null, expirationTime: input.subscription?.expirationTime ?? null, expired: input.subscription?.expired ?? false, rotation: input.rotation });
}
function sameSnapshot(a: PWAPushSnapshot, b: PWAPushSnapshot): boolean { return a.supported === b.supported && a.permission === b.permission && a.subscription?.id === b.subscription?.id && a.subscription?.expired === b.subscription?.expired && a.rotation === b.rotation; }

async function readyRegistration(): Promise<ServiceWorkerRegistrationLike | undefined> {
  const browser = browserLike();
  if (!browser || browser.isSecureContext === false) return undefined;
  const container = browser.navigator?.serviceWorker;
  if (!container) return undefined;
  return settledWorkerRegistration(container);
}
function preliminarySupport(): boolean { const browser = browserLike(); return !!browser && browser.isSecureContext !== false && !!browser.PushManager && !!browser.navigator?.serviceWorker; }
function browserLike(): BrowserLike | undefined { const root = globalThis as unknown as { window?: BrowserLike }; return root.window; }
function serviceWorkerContainer(): ServiceWorkerContainerLike | undefined { return browserLike()?.navigator?.serviceWorker; }
async function readPermission(manager: PushManagerLike, key?: Uint8Array): Promise<PWAPushPermission> {
  if (typeof manager.permissionState !== 'function') return 'prompt';
  try { return await manager.permissionState({ userVisibleOnly: true, ...(key ? { applicationServerKey: key } : {}) }); } catch { return 'prompt'; }
}
function normalizeApplicationServerKey(value: string | Uint8Array): Uint8Array {
  if (value instanceof Uint8Array) return validateApplicationServerKeyBytes(new Uint8Array(value));
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]+$/.test(value) || value.length > MAX_KEY_LENGTH) throw new TypeError('VX PWA Push applicationServerKey must be base64url or Uint8Array.');
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/');
  const padding = '='.repeat((4 - normalized.length % 4) % 4);
  const BufferCtor = (globalThis as unknown as { Buffer?: { from(value: string, encoding: string): { [index: number]: number; length: number } } }).Buffer;
  if (BufferCtor) { const decoded = BufferCtor.from(normalized + padding, 'base64'); return validateApplicationServerKeyBytes(Uint8Array.from({ length: decoded.length }, (_, i) => decoded[i]!)); }
  const atobFn = (globalThis as unknown as { atob?: (value: string) => string }).atob;
  if (!atobFn) throw new TypeError('VX PWA Push cannot decode applicationServerKey in this runtime.');
  const binary = atobFn(normalized + padding); return validateApplicationServerKeyBytes(Uint8Array.from(binary, (char) => char.charCodeAt(0)));
}
function keyFromSubscription(value: PushSubscriptionLike, name: 'p256dh' | 'auth'): string | null {
  if (typeof value.getKey !== 'function') return null;
  const key = value.getKey(name); return key ? base64url(new Uint8Array(key)) : null;
}
function arrayBufferValue(value: ArrayBuffer | ArrayBufferView | null | undefined): Uint8Array | null {
  if (!value) return null;
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
}
function base64url(value: Uint8Array): string {
  const BufferCtor = (globalThis as unknown as { Buffer?: { from(value: Uint8Array): { toString(encoding: string): string } } }).Buffer;
  if (BufferCtor) return BufferCtor.from(value).toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
  const btoaFn = (globalThis as unknown as { btoa?: (value: string) => string }).btoa;
  if (!btoaFn) throw new TypeError('VX PWA Push cannot encode subscription keys in this runtime.');
  let binary = ''; for (const byte of value) binary += String.fromCharCode(byte);
  return btoaFn(binary).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}
function validateApplicationServerKeyBytes(value: Uint8Array): Uint8Array { if (value.byteLength < 16 || value.byteLength > 1024) throw new TypeError('VX PWA Push applicationServerKey has an invalid decoded length.'); return value; }
function nullableBase64url(value: unknown, label: string): string | null {
  if (value === null) return null;
  if (typeof value !== 'string' || value.length > MAX_KEY_LENGTH || !/^[A-Za-z0-9_-]+$/.test(value)) throw new TypeError(`VX PWA Push ${label} must be base64url or null.`);
  return value;
}
function finiteTimestamp(value: unknown, label: string): number { if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) throw new TypeError(`VX PWA Push ${label} must be a finite epoch-millisecond timestamp.`); return value; }
function record(value: unknown): value is Record<string, unknown> { return !!value && typeof value === 'object' && !Array.isArray(value); }
function safeWorkerHint(value: unknown): PWAPushSubscriptionChangeHint | null {
  if (value == null) return null;
  if (!record(value)) return null;
  const endpoint = value['endpoint'];
  const expirationTime = value['expirationTime'];
  if (endpoint !== null && endpoint !== undefined) {
    if (typeof endpoint !== 'string' || endpoint.length === 0 || endpoint.length > MAX_ENDPOINT_LENGTH) return null;
    try { if (new URL(endpoint).protocol !== 'https:') return null; } catch { return null; }
  }
  if (expirationTime !== null && expirationTime !== undefined && (typeof expirationTime !== 'number' || !Number.isFinite(expirationTime) || expirationTime < 0)) return null;
  return Object.freeze({ endpoint: typeof endpoint === 'string' ? endpoint : null, expirationTime: typeof expirationTime === 'number' ? expirationTime : null });
}
function unsupportedError(feature: string): Error { return namedError('NotSupportedError', `VX PWA Push is unsupported because ${feature} is unavailable.`); }
function namedError(name: string, message: string): Error { const error = new Error(message); error.name = name; return error; }
