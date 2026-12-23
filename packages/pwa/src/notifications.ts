import { hasWhitespaceOrControl } from './url-safety.js';
import { settledWorkerRegistration } from './worker-ready.js';
export type PWANotificationPermission = 'default' | 'granted' | 'denied' | 'unsupported';
export type PWANotificationDirection = 'auto' | 'ltr' | 'rtl';

export interface PWANotificationAction {
  action: string;
  title: string;
  icon?: string;
  /** Same-origin root-relative destination used by the VX worker click fallback. */
  navigate?: string;
}

export interface PWANotificationOptions {
  body?: string;
  dir?: PWANotificationDirection;
  lang?: string;
  tag?: string;
  image?: string;
  icon?: string;
  badge?: string;
  navigate?: string;
  data?: unknown;
  timestamp?: number;
  renotify?: boolean;
  silent?: boolean;
  requireInteraction?: boolean;
  vibrate?: readonly number[];
  actions?: readonly PWANotificationAction[];
}

export interface PWANotificationSnapshot {
  supported: boolean;
  permission: PWANotificationPermission;
}

export interface PWANotificationsController {
  readonly supported: boolean;
  readonly permission: PWANotificationPermission;
  snapshot(): PWANotificationSnapshot;
  refresh(): PWANotificationSnapshot;
  /** Permission UI is requested only when application code explicitly calls this method. */
  requestPermission(): Promise<PWANotificationPermission>;
  /** Displays a persistent notification through the active VX Service Worker. */
  show(title: string, options?: PWANotificationOptions): Promise<void>;
}

export interface PWAPushNotificationEnvelope {
  schema: 'vx.pwa.push-notification';
  version: 1;
  notification: Readonly<{ title: string; options: PWANotificationOptions }>;
}

export interface PWANotificationWorkerEvent {
  type: 'click' | 'close';
  action?: string;
  tag?: string;
  navigate?: string;
}

type NotificationCtorLike = {
  permission?: string;
  requestPermission?: () => Promise<string>;
};
type RegistrationLike = {
  showNotification?: (title: string, options?: Record<string, unknown>) => Promise<void>;
};
type ServiceWorkerContainerLike = {
  ready: Promise<RegistrationLike>;
  addEventListener?(type: string, listener: (event: unknown) => void): void;
  removeEventListener?(type: string, listener: (event: unknown) => void): void;
};
type BrowserLike = { isSecureContext?: boolean; Notification?: NotificationCtorLike; navigator?: { serviceWorker?: ServiceWorkerContainerLike } };

const MAX_TITLE = 256;
const MAX_TEXT = 4096;
const MAX_TAG = 256;
const MAX_ACTIONS = 8;
const MAX_DATA_JSON = 16 * 1024;

export function createPWANotificationsController(): PWANotificationsController {
  let current = readSnapshot();
  return Object.freeze({
    get supported() { return current.supported; },
    get permission() { return current.permission; },
    snapshot() { return current; },
    refresh() { current = readSnapshot(); return current; },
    async requestPermission() {
      const browser = browserLike();
      const NotificationCtor = browser?.Notification;
      if (!browser || browser.isSecureContext === false || typeof NotificationCtor?.requestPermission !== 'function') {
        current = Object.freeze({ supported: false, permission: 'unsupported' as const });
        return current.permission;
      }
      const permission = normalizePermission(await NotificationCtor.requestPermission());
      current = Object.freeze({ supported: true, permission });
      return permission;
    },
    async show(title: string, options: PWANotificationOptions = {}) {
      const normalizedTitle = requiredText(title, 'title', MAX_TITLE);
      const normalized = normalizeNotificationOptions(options);
      current = readSnapshot();
      if (!current.supported) throw namedError('NotSupportedError', 'VX PWA Notifications are unsupported in this context.');
      if (current.permission !== 'granted') throw namedError('NotAllowedError', `VX PWA Notifications permission is '${current.permission}'.`);
      const registration = await readyRegistration();
      if (!registration?.showNotification) throw namedError('NotSupportedError', 'VX PWA Notifications require an active Service Worker registration.');
      await registration.showNotification(normalizedTitle, workerNotificationOptions(normalized));
    }
  });
}

/** Creates the only push payload shape that the VX worker may automatically present as a notification. */
export function createPWAPushNotificationEnvelope(title: string, options: PWANotificationOptions = {}): PWAPushNotificationEnvelope {
  return Object.freeze({ schema: 'vx.pwa.push-notification', version: 1, notification: Object.freeze({ title: requiredText(title, 'title', MAX_TITLE), options: normalizeNotificationOptions(options) }) });
}

export function parsePWAPushNotificationEnvelope(input: unknown): PWAPushNotificationEnvelope {
  if (!record(input) || input['schema'] !== 'vx.pwa.push-notification' || input['version'] !== 1 || !record(input['notification'])) throw new TypeError('VX PWA push-notification envelope has an unsupported schema.');
  const notification = input['notification'];
  return createPWAPushNotificationEnvelope(requiredText(notification['title'], 'notification.title', MAX_TITLE), record(notification['options']) ? notification['options'] as PWANotificationOptions : {});
}

export interface PWAPushEnvelopeSerializeOptions {
  /** Must match `notifications.maxPushPayloadBytes` of the application, which is what its worker enforces. Defaults to 16 KiB. */
  readonly maxBytes?: number;
}

export function serializePWAPushNotificationEnvelope(input: PWAPushNotificationEnvelope, options: PWAPushEnvelopeSerializeOptions = {}): string {
  const maxBytes = options.maxBytes ?? MAX_DATA_JSON;
  if (!Number.isInteger(maxBytes) || maxBytes < 1024 || maxBytes > 64 * 1024) throw new RangeError('VX PWA push-notification maxBytes must be an integer between 1024 and 65536.');
  const envelope = parsePWAPushNotificationEnvelope(input);
  const serialized = JSON.stringify(envelope);
  if (utf8Length(serialized) > maxBytes) throw new TypeError(`VX PWA push-notification envelope exceeds ${maxBytes} bytes.`);
  return serialized;
}

/** Observes click/close events forwarded by the framework worker. No listener is installed unless the app asks. */
export function onPWANotificationEvent(listener: (event: PWANotificationWorkerEvent) => void): () => void {
  if (typeof listener !== 'function') throw new TypeError('VX PWA Notifications event listener must be a function.');
  const container = browserLike()?.navigator?.serviceWorker;
  if (!container?.addEventListener || !container.removeEventListener) return () => {};
  const handler = (event: unknown) => {
    const data = record(event) ? event['data'] : undefined;
    if (!record(data) || data['vxPwa'] !== 1 || (data['type'] !== 'notification-click' && data['type'] !== 'notification-close')) return;
    listener(Object.freeze({
      type: data['type'] === 'notification-click' ? 'click' : 'close',
      ...(typeof data['action'] === 'string' && data['action'] ? { action: data['action'] } : {}),
      ...(typeof data['tag'] === 'string' && data['tag'] ? { tag: data['tag'] } : {}),
      ...(typeof data['navigate'] === 'string' && data['navigate'] ? { navigate: data['navigate'] } : {})
    }));
  };
  container.addEventListener('message', handler);
  return () => container.removeEventListener?.('message', handler);
}

export function normalizeNotificationOptions(input: PWANotificationOptions): PWANotificationOptions {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new TypeError('VX PWA notification options must be an object.');
  const allowed = new Set(['body','dir','lang','tag','image','icon','badge','navigate','data','timestamp','renotify','silent','requireInteraction','vibrate','actions']);
  for (const key of Object.keys(input)) if (!allowed.has(key)) throw new TypeError(`VX PWA notification option '${key}' is unsupported.`);
  const tag = optionalText(input.tag, 'tag', MAX_TAG);
  const silent = optionalBoolean(input.silent, 'silent');
  const vibrate = normalizeVibrate(input.vibrate);
  if (silent === true && vibrate) throw new TypeError('VX PWA notification cannot combine silent:true with vibrate.');
  const renotify = optionalBoolean(input.renotify, 'renotify');
  if (renotify === true && !tag) throw new TypeError('VX PWA notification renotify:true requires a non-empty tag.');
  const data = normalizeData(input.data);
  const actions = normalizeActions(input.actions);
  return Object.freeze({
    ...(optionalText(input.body, 'body', MAX_TEXT) ? { body: optionalText(input.body, 'body', MAX_TEXT)! } : {}),
    ...(input.dir !== undefined ? { dir: enumValue(input.dir, ['auto','ltr','rtl'], 'dir') as PWANotificationDirection } : {}),
    ...(optionalText(input.lang, 'lang', 128) ? { lang: optionalText(input.lang, 'lang', 128)! } : {}),
    ...(tag ? { tag } : {}),
    ...(input.image !== undefined ? { image: safeAssetPath(input.image, 'image') } : {}),
    ...(input.icon !== undefined ? { icon: safeAssetPath(input.icon, 'icon') } : {}),
    ...(input.badge !== undefined ? { badge: safeAssetPath(input.badge, 'badge') } : {}),
    ...(input.navigate !== undefined ? { navigate: safeNavigate(input.navigate, 'navigate') } : {}),
    ...(data !== undefined ? { data } : {}),
    ...(input.timestamp !== undefined ? { timestamp: finiteTimestamp(input.timestamp) } : {}),
    ...(renotify !== undefined ? { renotify } : {}),
    ...(silent !== undefined ? { silent } : {}),
    ...(input.requireInteraction !== undefined ? { requireInteraction: optionalBoolean(input.requireInteraction, 'requireInteraction')! } : {}),
    ...(vibrate ? { vibrate } : {}),
    ...(actions ? { actions } : {})
  });
}

function workerNotificationOptions(options: PWANotificationOptions): Record<string, unknown> {
  const actions = options.actions?.map((action) => ({ action: action.action, title: action.title, ...(action.icon ? { icon: action.icon } : {}) }));
  const actionNavigate = Object.fromEntries((options.actions ?? []).filter((action) => action.navigate).map((action) => [action.action, action.navigate!]));
  const data = Object.freeze({ vxPwa: 1, navigate: options.navigate ?? null, actionNavigate, payload: options.data ?? null });
  return Object.freeze({ ...options, ...(actions ? { actions } : {}), data });
}

function readSnapshot(): PWANotificationSnapshot {
  const browser = browserLike();
  const supported = !!browser && browser.isSecureContext !== false && !!browser.Notification && !!browser.navigator?.serviceWorker;
  return Object.freeze({ supported, permission: supported ? normalizePermission(browser!.Notification!.permission) : 'unsupported' });
}
async function readyRegistration(): Promise<RegistrationLike | undefined> { return settledWorkerRegistration(browserLike()?.navigator?.serviceWorker); }
function browserLike(): BrowserLike | undefined { return (globalThis as unknown as { window?: BrowserLike }).window; }
function normalizePermission(value: unknown): PWANotificationPermission { return value === 'granted' || value === 'denied' || value === 'default' ? value : 'default'; }
function normalizeActions(value: unknown): readonly PWANotificationAction[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || value.length > MAX_ACTIONS) throw new TypeError(`VX PWA notification actions must contain at most ${MAX_ACTIONS} entries.`);
  const seen = new Set<string>();
  return Object.freeze(value.map((entry, index) => {
    if (!record(entry)) throw new TypeError(`VX PWA notification actions[${index}] must be an object.`);
    const action = requiredText(entry['action'], `actions[${index}].action`, 128);
    if (action === '__proto__' || action === 'prototype' || action === 'constructor') throw new TypeError(`VX PWA notification action '${action}' is reserved.`);
    if (seen.has(action)) throw new TypeError(`VX PWA notification action '${action}' is duplicated.`); seen.add(action);
    return Object.freeze({ action, title: requiredText(entry['title'], `actions[${index}].title`, 256), ...(entry['icon'] !== undefined ? { icon: safeAssetPath(entry['icon'], `actions[${index}].icon`) } : {}), ...(entry['navigate'] !== undefined ? { navigate: safeNavigate(entry['navigate'], `actions[${index}].navigate`) } : {}) });
  }));
}
function normalizeVibrate(value: unknown): readonly number[] | undefined { if (value === undefined) return undefined; if (!Array.isArray(value) || value.length > 32 || value.some((item) => !Number.isSafeInteger(item) || item < 0 || item > 60_000)) throw new TypeError('VX PWA notification vibrate must be an array of at most 32 non-negative millisecond integers.'); return Object.freeze([...value] as number[]); }
function normalizeData(value: unknown): unknown { if (value === undefined) return undefined; let serialized: string; try { serialized = JSON.stringify(value); } catch { throw new TypeError('VX PWA notification data must be JSON-serializable.'); } if (serialized === undefined) throw new TypeError('VX PWA notification data must be JSON-serializable.'); if (utf8Length(serialized) > MAX_DATA_JSON) throw new TypeError(`VX PWA notification data exceeds ${MAX_DATA_JSON} bytes.`); return JSON.parse(serialized); }
function safeAssetPath(value: unknown, label: string): string { if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//') || value.includes('\\') || value.includes('#') || hasWhitespaceOrControl(value)) throw new TypeError(`VX PWA notification ${label} must be a same-origin root-relative URL without whitespace, control characters or a fragment.`); if (value.split(/[?#]/,1)[0]!.split('/').some((segment) => segment === '..')) throw new TypeError(`VX PWA notification ${label} contains an unsafe path segment.`); return value; }
function safeNavigate(value: unknown, label: string): string { const path = safeAssetPath(value, label); if (path.includes('#')) throw new TypeError(`VX PWA notification ${label} must not contain a fragment.`); return path; }
function requiredText(value: unknown, label: string, max: number): string { if (typeof value !== 'string') throw new TypeError(`VX PWA notification ${label} must be a string.`); const text = value.trim(); if (!text || text.length > max || /[\0\r\n]/.test(text)) throw new TypeError(`VX PWA notification ${label} is invalid.`); return text; }
function optionalText(value: unknown, label: string, max: number): string | undefined { if (value === undefined) return undefined; return requiredText(value, label, max); }
function optionalBoolean(value: unknown, label: string): boolean | undefined { if (value === undefined) return undefined; if (typeof value !== 'boolean') throw new TypeError(`VX PWA notification ${label} must be a boolean.`); return value; }
function enumValue(value: unknown, allowed: readonly string[], label: string): string { if (typeof value !== 'string' || !allowed.includes(value)) throw new TypeError(`VX PWA notification ${label} has unsupported value '${String(value)}'.`); return value; }
function finiteTimestamp(value: unknown): number { if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) throw new TypeError('VX PWA notification timestamp must be a finite epoch-millisecond value.'); return value; }
function utf8Length(value: string): number { return new TextEncoder().encode(value).byteLength; }
function record(value: unknown): value is Record<string, unknown> { return !!value && typeof value === 'object' && !Array.isArray(value); }
function namedError(name: string, message: string): Error { const error = new Error(message); error.name = name; return error; }
