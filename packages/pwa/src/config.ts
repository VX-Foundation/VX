import { hasWhitespaceOrControl } from './url-safety.js';
import type { IntegrationRef, PluginGrantConfig } from '@vx-foundation/types';
import {
  PWA_FOUNDATION_ARTIFACT,
  PWA_MANIFEST_ARTIFACT,
  PWA_PLUGIN_NAME,
  type PWAIconConfig,
  type PWAImageResourceConfig,
  type PWAOptions,
  type PWAResolvedConfig,
  type PWAShortcutConfig
} from './contract.js';

const ALLOWED_OPTIONS = new Set([
  'enabled', 'name', 'shortName', 'description', 'id', 'startUrl', 'scope', 'display', 'displayOverride',
  'orientation', 'themeColor', 'backgroundColor', 'language', 'direction', 'categories', 'icons', 'screenshots',
  'shortcuts', 'crossOrigin', 'serviceWorker', 'precache', 'runtimeCache', 'offline', 'updates', 'push', 'notifications', 'background'
]);
const DISPLAY = new Set(['fullscreen', 'standalone', 'minimal-ui', 'browser']);
const ORIENTATION = new Set(['any', 'natural', 'landscape', 'portrait', 'portrait-primary', 'portrait-secondary', 'landscape-primary', 'landscape-secondary']);
const DIRECTION = new Set(['ltr', 'rtl', 'auto']);
const PURPOSE = new Set(['any', 'maskable', 'monochrome']);

export function normalizePWAOptions(value: unknown = {}): PWAResolvedConfig {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError('VX PWA options must be an object.');
  const input = value as Record<string, unknown>;
  for (const key of Object.keys(input)) if (!ALLOWED_OPTIONS.has(key)) throw new Error(`VX_PWA_UNKNOWN_OPTION: Unknown PWA option '${key}'.`);
  const enabled = optionalBoolean(input['enabled'], 'enabled') ?? true;
  const display = (optionalEnum(input['display'], DISPLAY, 'display') ?? 'standalone') as PWAResolvedConfig['display'];
  const displayOverride = (optionalEnumArray(input['displayOverride'], DISPLAY, 'displayOverride') ?? Object.freeze([])) as PWAResolvedConfig['displayOverride'];
  const categories = optionalTextArray(input['categories'], 'categories') ?? Object.freeze([]);
  const icons = normalizeIcons(input['icons']);
  const name = optionalText(input['name'], 'name');
  const shortName = optionalText(input['shortName'], 'shortName');
  const description = optionalText(input['description'], 'description');
  const id = optionalPath(input['id'], 'id');
  const startUrl = optionalPath(input['startUrl'], 'startUrl');
  const scope = optionalPath(input['scope'], 'scope');
  const orientation = optionalEnum(input['orientation'], ORIENTATION, 'orientation') as PWAResolvedConfig['orientation'];
  const themeColor = optionalText(input['themeColor'], 'themeColor');
  const backgroundColor = optionalText(input['backgroundColor'], 'backgroundColor');
  const language = optionalLanguage(input['language']);
  const direction = optionalEnum(input['direction'], DIRECTION, 'direction') as PWAResolvedConfig['direction'];
  const screenshots = input['screenshots'] !== undefined ? normalizeScreenshots(input['screenshots']) : undefined;
  const shortcuts = input['shortcuts'] !== undefined ? normalizeShortcuts(input['shortcuts']) : undefined;
  const crossOrigin = optionalEnum(input['crossOrigin'], new Set(['anonymous', 'use-credentials']), 'crossOrigin') as PWAResolvedConfig['crossOrigin'];
  const serviceWorker = normalizeServiceWorker(input['serviceWorker']);
  const precache = normalizePrecache(input['precache'], serviceWorker);
  const runtimeCache = normalizeRuntimeCache(input['runtimeCache'], serviceWorker);
  const offline = normalizeOffline(input['offline'], serviceWorker);
  const updates = normalizeUpdates(input['updates'], serviceWorker);
  const push = normalizePush(input['push'], serviceWorker);
  const notifications = normalizeNotifications(input['notifications'], serviceWorker);
  const background = normalizeBackground(input['background'], serviceWorker);
  return Object.freeze({
    enabled, display, displayOverride, categories, icons,
    ...(name !== undefined ? { name } : {}),
    ...(shortName !== undefined ? { shortName } : {}),
    ...(description !== undefined ? { description } : {}),
    ...(id !== undefined ? { id } : {}),
    ...(startUrl !== undefined ? { startUrl } : {}),
    ...(scope !== undefined ? { scope } : {}),
    ...(orientation !== undefined ? { orientation } : {}),
    ...(themeColor !== undefined ? { themeColor } : {}),
    ...(backgroundColor !== undefined ? { backgroundColor } : {}),
    ...(language !== undefined ? { language } : {}),
    ...(direction !== undefined ? { direction } : {}),
    ...(screenshots !== undefined ? { screenshots } : {}),
    ...(shortcuts !== undefined ? { shortcuts } : {}),
    ...(crossOrigin !== undefined ? { crossOrigin } : {}),
    serviceWorker,
    precache,
    runtimeCache,
    offline,
    updates,
    push,
    notifications,
    background
  });
}

/** Typed helper for the regular VX integrations array. */
export function pwa(options: PWAOptions = {}): IntegrationRef {
  const normalized = normalizePWAOptions(options);
  return Object.freeze({ name: PWA_PLUGIN_NAME, options: freezeOptions(normalized) as unknown as Record<string, unknown> });
}

/** Minimal exact Plugin API grant required by the optional PWA integration through P10. */
export function pwaGrant(): PluginGrantConfig {
  return Object.freeze({
    capabilities: Object.freeze(['build', 'emit-file', 'document-metadata', 'service-worker'] as const),
    permissions: Object.freeze(['write-output'] as const),
    outputWrite: Object.freeze([PWA_FOUNDATION_ARTIFACT, PWA_MANIFEST_ARTIFACT])
  });
}

function normalizeServiceWorker(value: unknown): PWAResolvedConfig['serviceWorker'] {
  if (value === false) return false;
  if (value === undefined || value === true) return Object.freeze({ updateViaCache: 'none' as const });
  if (!record(value)) throw new TypeError('VX PWA serviceWorker must be a boolean or object.');
  allowedKeys(value, ['scope', 'updateViaCache'], 'serviceWorker');
  const scope = optionalPath(value['scope'], 'serviceWorker.scope');
  if (scope !== undefined && !scope.endsWith('/')) throw new TypeError('VX PWA serviceWorker.scope must end with / so its ownership boundary is explicit.');
  const updateViaCache = (optionalEnum(value['updateViaCache'], new Set(['none', 'imports', 'all']), 'serviceWorker.updateViaCache') ?? 'none') as 'none' | 'imports' | 'all';
  if (updateViaCache !== 'none') throw new Error(`VX_PWA_UPDATE_CACHE_POLICY_DENIED: P10 requires serviceWorker.updateViaCache to be 'none'; received '${updateViaCache}'.`);
  return Object.freeze({ ...(scope !== undefined ? { scope } : {}), updateViaCache: 'none' as const });
}


function normalizePrecache(value: unknown, serviceWorker: PWAResolvedConfig['serviceWorker']): PWAResolvedConfig['precache'] {
  if (serviceWorker === false) {
    if (value !== undefined && value !== false) throw new Error('VX_PWA_PRECACHE_REQUIRES_SERVICE_WORKER: precache requires serviceWorker to be enabled.');
    return false;
  }
  if (value === false) return false;
  const defaults = Object.freeze({
    strategy: 'critical' as const,
    additionalAssets: Object.freeze([] as string[]),
    maxEntries: 128,
    maxBytes: 20 * 1024 * 1024,
    maxAssetBytes: 4 * 1024 * 1024
  });
  if (value === undefined || value === true) return defaults;
  if (!record(value)) throw new TypeError('VX PWA precache must be a boolean or object.');
  allowedKeys(value, ['strategy', 'additionalAssets', 'maxEntries', 'maxBytes', 'maxAssetBytes'], 'precache');
  const strategy = (optionalEnum(value['strategy'], new Set(['critical']), 'precache.strategy') ?? 'critical') as 'critical';
  const additionalAssets = normalizePrecacheAssets(value['additionalAssets']);
  const maxEntries = optionalPositiveInteger(value['maxEntries'], 'precache.maxEntries', 1, 4096) ?? defaults.maxEntries;
  const maxBytes = optionalPositiveInteger(value['maxBytes'], 'precache.maxBytes', 1024, 512 * 1024 * 1024) ?? defaults.maxBytes;
  const maxAssetBytes = optionalPositiveInteger(value['maxAssetBytes'], 'precache.maxAssetBytes', 1, 128 * 1024 * 1024) ?? Math.min(defaults.maxAssetBytes, maxBytes);
  if (maxAssetBytes > maxBytes) throw new TypeError('VX PWA precache.maxAssetBytes cannot exceed precache.maxBytes.');
  return Object.freeze({ strategy, additionalAssets, maxEntries, maxBytes, maxAssetBytes });
}





function normalizeBackground(value: unknown, serviceWorker: PWAResolvedConfig['serviceWorker']): PWAResolvedConfig['background'] {
  if (serviceWorker === false) {
    if (value !== undefined && value !== false) throw new Error('VX_PWA_BACKGROUND_REQUIRES_SERVICE_WORKER: background capabilities require serviceWorker to be enabled.');
    return false;
  }
  if (value === undefined || value === false) return false;
  if (!record(value)) throw new TypeError('VX PWA background must be false or an object.');
  allowedKeys(value, ['sync', 'periodicSync'], 'background');
  const sync = normalizeBackgroundCapability(value['sync'], 'background.sync');
  const periodicSync = normalizeBackgroundCapability(value['periodicSync'], 'background.periodicSync');
  if (sync === false && periodicSync === false) return false;
  return Object.freeze({ sync, periodicSync });
}

function normalizeBackgroundCapability(value: unknown, label: string): false | Readonly<{ enabled: true; fallback: 'foreground' }> {
  if (value === undefined || value === false) return false;
  if (!record(value)) throw new TypeError(`VX PWA ${label} must be false or an object with enabled:true and fallback:'foreground'.`);
  allowedKeys(value, ['enabled', 'fallback'], label);
  const enabled = optionalBoolean(value['enabled'], `${label}.enabled`) ?? true;
  if (!enabled) return false;
  if (value['fallback'] !== 'foreground') throw new Error(`VX_PWA_BACKGROUND_FALLBACK_REQUIRED: ${label}.fallback must be 'foreground' whenever the capability is enabled.`);
  return Object.freeze({ enabled: true as const, fallback: 'foreground' as const });
}

function normalizePush(value: unknown, serviceWorker: PWAResolvedConfig['serviceWorker']): PWAResolvedConfig['push'] {
  if (serviceWorker === false) {
    if (value !== undefined && value !== false) throw new Error('VX_PWA_PUSH_REQUIRES_SERVICE_WORKER: push requires serviceWorker to be enabled.');
    return false;
  }
  if (value === undefined || value === false) return false;
  if (value === true) return Object.freeze({ mode: 'user-visible' as const });
  if (!record(value)) throw new TypeError('VX PWA push must be a boolean or object.');
  allowedKeys(value, ['mode'], 'push');
  const mode = (optionalEnum(value['mode'], new Set(['user-visible']), 'push.mode') ?? 'user-visible') as 'user-visible';
  return Object.freeze({ mode });
}

function normalizeNotifications(value: unknown, serviceWorker: PWAResolvedConfig['serviceWorker']): PWAResolvedConfig['notifications'] {
  if (serviceWorker === false) {
    if (value !== undefined && value !== false) throw new Error('VX_PWA_NOTIFICATIONS_REQUIRE_SERVICE_WORKER: notifications require serviceWorker to be enabled.');
    return false;
  }
  if (value === undefined || value === false) return false;
  const defaults = Object.freeze({ maxPushPayloadBytes: 16 * 1024 });
  if (value === true) return defaults;
  if (!record(value)) throw new TypeError('VX PWA notifications must be a boolean or object.');
  allowedKeys(value, ['maxPushPayloadBytes'], 'notifications');
  return Object.freeze({ maxPushPayloadBytes: optionalPositiveInteger(value['maxPushPayloadBytes'], 'notifications.maxPushPayloadBytes', 1024, 64 * 1024) ?? defaults.maxPushPayloadBytes });
}

function normalizeUpdates(value: unknown, serviceWorker: PWAResolvedConfig['serviceWorker']): PWAResolvedConfig['updates'] {
  if (serviceWorker === false) {
    if (value !== undefined && value !== false) throw new Error('VX_PWA_UPDATES_REQUIRES_SERVICE_WORKER: updates require serviceWorker to be enabled.');
    return false;
  }
  if (value === false) return false;
  const defaults = Object.freeze({ strategy: 'prompt' as const, coordinationTimeoutMs: 1500 });
  if (value === undefined || value === true) return defaults;
  if (!record(value)) throw new TypeError('VX PWA updates must be a boolean or object.');
  allowedKeys(value, ['strategy', 'coordinationTimeoutMs'], 'updates');
  const strategy = (optionalEnum(value['strategy'], new Set(['prompt', 'on-reload', 'automatic-safe', 'manual']), 'updates.strategy') ?? 'prompt') as PWAResolvedConfig['updates'] extends false ? never : 'prompt' | 'on-reload' | 'automatic-safe' | 'manual';
  const coordinationTimeoutMs = optionalPositiveInteger(value['coordinationTimeoutMs'], 'updates.coordinationTimeoutMs', 250, 10_000) ?? defaults.coordinationTimeoutMs;
  return Object.freeze({ strategy, coordinationTimeoutMs });
}

function normalizeOffline(value: unknown, serviceWorker: PWAResolvedConfig['serviceWorker']): PWAResolvedConfig['offline'] {
  if (serviceWorker === false) {
    if (value !== undefined && value !== false) throw new Error('VX_PWA_OFFLINE_REQUIRES_SERVICE_WORKER: offline navigation requires serviceWorker to be enabled.');
    return false;
  }
  if (value === undefined || value === false) return false;
  if (!record(value)) throw new TypeError('VX PWA offline must be false or an object.');
  allowedKeys(value, ['fallback', 'strategy', 'networkTimeoutMs', 'documents'], 'offline');
  const fallback = optionalPath(value['fallback'], 'offline.fallback');
  if (!fallback || fallback.includes('?')) throw new TypeError('VX PWA offline.fallback must be an exact same-origin root-relative route without query or fragment.');
  const strategy = (optionalEnum(value['strategy'], new Set(['network-first']), 'offline.strategy') ?? 'network-first') as 'network-first';
  const networkTimeoutMs = optionalPositiveInteger(value['networkTimeoutMs'], 'offline.networkTimeoutMs', 100, 60_000) ?? 4_000;
  const documents = normalizeOfflineDocuments(value['documents']);
  return Object.freeze({ fallback, strategy, networkTimeoutMs, documents });
}

function normalizeOfflineDocuments(value: unknown): PWAResolvedConfig['offline'] extends false ? never : false | Readonly<{ maxEntries: number; maxBytes: number; maxDocumentBytes: number; maxAgeSeconds: number }> {
  if (value === undefined || value === false) return false;
  const defaults = Object.freeze({ maxEntries: 24, maxBytes: 12 * 1024 * 1024, maxDocumentBytes: 2 * 1024 * 1024, maxAgeSeconds: 24 * 60 * 60 });
  if (value === true) return defaults;
  if (!record(value)) throw new TypeError('VX PWA offline.documents must be a boolean or object.');
  allowedKeys(value, ['maxEntries', 'maxBytes', 'maxDocumentBytes', 'maxAgeSeconds'], 'offline.documents');
  const maxEntries = optionalPositiveInteger(value['maxEntries'], 'offline.documents.maxEntries', 1, 256) ?? defaults.maxEntries;
  const maxBytes = optionalPositiveInteger(value['maxBytes'], 'offline.documents.maxBytes', 1024, 128 * 1024 * 1024) ?? defaults.maxBytes;
  const maxDocumentBytes = optionalPositiveInteger(value['maxDocumentBytes'], 'offline.documents.maxDocumentBytes', 1024, 16 * 1024 * 1024) ?? Math.min(defaults.maxDocumentBytes, maxBytes);
  const maxAgeSeconds = optionalPositiveInteger(value['maxAgeSeconds'], 'offline.documents.maxAgeSeconds', 1, 30 * 24 * 60 * 60) ?? defaults.maxAgeSeconds;
  if (maxDocumentBytes > maxBytes) throw new TypeError('VX PWA offline.documents.maxDocumentBytes cannot exceed offline.documents.maxBytes.');
  return Object.freeze({ maxEntries, maxBytes, maxDocumentBytes, maxAgeSeconds });
}

function normalizeRuntimeCache(value: unknown, serviceWorker: PWAResolvedConfig['serviceWorker']): PWAResolvedConfig['runtimeCache'] {
  if (serviceWorker === false) {
    if (value !== undefined && value !== false) throw new Error('VX_PWA_RUNTIME_CACHE_REQUIRES_SERVICE_WORKER: runtimeCache requires serviceWorker to be enabled.');
    return false;
  }
  if (value === false) return false;
  const safeDefaults = Object.freeze({
    images: Object.freeze({ strategy: 'stale-while-revalidate' as const, maxEntries: 128, maxBytes: 64 * 1024 * 1024, maxResponseBytes: 8 * 1024 * 1024, maxAgeSeconds: 30 * 24 * 60 * 60 }),
    fonts: Object.freeze({ strategy: 'cache-first' as const, maxEntries: 32, maxBytes: 32 * 1024 * 1024, maxResponseBytes: 8 * 1024 * 1024, maxAgeSeconds: 365 * 24 * 60 * 60 })
  });
  const input = value === undefined || value === true ? safeDefaults : value;
  if (!record(input)) throw new TypeError('VX PWA runtimeCache must be a boolean or object.');
  allowedKeys(input, ['images', 'fonts', 'styles', 'scripts', 'media'], 'runtimeCache');
  const definitions = [
    ['images', 'image', safeDefaults.images],
    ['fonts', 'font', safeDefaults.fonts],
    ['styles', 'style', undefined],
    ['scripts', 'script', undefined],
    ['media', 'media', undefined]
  ] as const;
  const rules = [];
  for (const [key, resource, defaults] of definitions) {
    const raw = input[key];
    if (raw === false || (raw === undefined && defaults === undefined)) continue;
    const normalized = normalizeRuntimeCacheRule(raw === undefined || raw === true ? {} : raw, `runtimeCache.${key}`, defaults);
    rules.push(Object.freeze({ resource, ...normalized }));
  }
  if (rules.length === 0) return false;
  return Object.freeze({ rules: Object.freeze(rules) });
}

function normalizeRuntimeCacheRule(
  value: unknown,
  label: string,
  defaults?: Readonly<{ strategy: 'cache-first' | 'stale-while-revalidate'; maxEntries: number; maxBytes: number; maxResponseBytes: number; maxAgeSeconds: number }>
): Readonly<{ strategy: 'network-only' | 'cache-only' | 'cache-first' | 'network-first' | 'stale-while-revalidate'; maxEntries: number; maxBytes: number; maxResponseBytes: number; maxAgeSeconds: number; networkTimeoutMs?: number }> {
  if (!record(value)) throw new TypeError(`VX PWA ${label} must be false, true, or an object.`);
  allowedKeys(value, ['strategy', 'maxEntries', 'maxBytes', 'maxResponseBytes', 'maxAgeSeconds', 'networkTimeoutMs'], label);
  const strategy = (optionalEnum(value['strategy'], new Set(['network-only', 'cache-only', 'cache-first', 'network-first', 'stale-while-revalidate']), `${label}.strategy`) ?? defaults?.strategy ?? 'stale-while-revalidate') as 'network-only' | 'cache-only' | 'cache-first' | 'network-first' | 'stale-while-revalidate';
  const maxEntries = optionalPositiveInteger(value['maxEntries'], `${label}.maxEntries`, 1, 4096) ?? defaults?.maxEntries ?? 64;
  const maxBytes = optionalPositiveInteger(value['maxBytes'], `${label}.maxBytes`, 1024, 512 * 1024 * 1024) ?? defaults?.maxBytes ?? 32 * 1024 * 1024;
  const maxResponseBytes = optionalPositiveInteger(value['maxResponseBytes'], `${label}.maxResponseBytes`, 1, 128 * 1024 * 1024) ?? Math.min(defaults?.maxResponseBytes ?? 8 * 1024 * 1024, maxBytes);
  const maxAgeSeconds = optionalPositiveInteger(value['maxAgeSeconds'], `${label}.maxAgeSeconds`, 1, 365 * 24 * 60 * 60) ?? defaults?.maxAgeSeconds ?? 7 * 24 * 60 * 60;
  const networkTimeoutMs = optionalPositiveInteger(value['networkTimeoutMs'], `${label}.networkTimeoutMs`, 50, 60_000);
  if (maxResponseBytes > maxBytes) throw new TypeError(`VX PWA ${label}.maxResponseBytes cannot exceed maxBytes.`);
  if (strategy !== 'network-first' && networkTimeoutMs !== undefined) throw new TypeError(`VX PWA ${label}.networkTimeoutMs is only valid with strategy 'network-first'.`);
  return Object.freeze({ strategy, maxEntries, maxBytes, maxResponseBytes, maxAgeSeconds, ...(strategy === 'network-first' ? { networkTimeoutMs: networkTimeoutMs ?? 3000 } : {}) });
}

function normalizePrecacheAssets(value: unknown): readonly string[] {
  if (value === undefined) return Object.freeze([]);
  if (!Array.isArray(value) || value.length > 256) throw new TypeError('VX PWA precache.additionalAssets must be an array with at most 256 entries.');
  const output = value.map((entry, index) => {
    if (typeof entry !== 'string') throw new TypeError(`VX PWA precache.additionalAssets[${index}] must be a string.`);
    return requiredPublicPath(entry, `precache.additionalAssets[${index}]`);
  });
  return Object.freeze([...new Set(output)].sort());
}

function optionalPositiveInteger(value: unknown, label: string, minimum: number, maximum: number): number | undefined {
  if (value === undefined) return undefined;
  if (!Number.isSafeInteger(value) || (value as number) < minimum || (value as number) > maximum) throw new TypeError(`VX PWA option ${label} must be an integer between ${minimum} and ${maximum}.`);
  return value as number;
}

function requiredPublicPath(value: string, label: string): string {
  if (!value.startsWith('/') || value.startsWith('//') || value.includes('\\') || value.includes('\0') || /[?#\r\n]/.test(value)) throw new TypeError(`VX PWA ${label} must be an exact same-origin root-relative path without query or fragment.`);
  if (value.split('/').some((segment) => segment === '..')) throw new TypeError(`VX PWA ${label} contains an unsafe path segment.`);
  return value;
}

function normalizeIcons(value: unknown): 'auto' | readonly PWAIconConfig[] {
  if (value === undefined || value === 'auto') return 'auto';
  if (!Array.isArray(value)) throw new TypeError("VX PWA icons must be 'auto' or an array.");
  return Object.freeze(value.map((item, index) => normalizeIcon(item, `icons[${index}]`)));
}
function normalizeIcon(value: unknown, label: string): PWAIconConfig {
  if (!record(value)) throw new TypeError(`VX PWA ${label} must be an object.`);
  allowedKeys(value, ['src', 'sizes', 'type', 'purpose'], label);
  const src = requiredAssetPath(value['src'], `${label}.src`);
  const purpose = value['purpose'] === undefined ? Object.freeze(['any'] as const) : optionalEnumArray(value['purpose'], PURPOSE, `${label}.purpose`);
  if (!purpose || purpose.length === 0) throw new TypeError(`VX PWA ${label}.purpose must contain at least one purpose.`);
  return Object.freeze({ src, ...(optionalSizes(value['sizes'], `${label}.sizes`) ? { sizes: optionalSizes(value['sizes'], `${label}.sizes`)! } : {}), ...(optionalMime(value['type'], `${label}.type`) ? { type: optionalMime(value['type'], `${label}.type`)! } : {}), purpose: purpose as readonly ('any' | 'maskable' | 'monochrome')[] });
}
function normalizeScreenshots(value: unknown): readonly PWAImageResourceConfig[] {
  if (!Array.isArray(value)) throw new TypeError('VX PWA screenshots must be an array.');
  return Object.freeze(value.map((item, index) => {
    const label = `screenshots[${index}]`;
    if (!record(item)) throw new TypeError(`VX PWA ${label} must be an object.`);
    allowedKeys(item, ['src', 'sizes', 'type', 'formFactor', 'label'], label);
    return Object.freeze({
      src: requiredAssetPath(item['src'], `${label}.src`),
      ...(optionalSizes(item['sizes'], `${label}.sizes`) ? { sizes: optionalSizes(item['sizes'], `${label}.sizes`)! } : {}),
      ...(optionalMime(item['type'], `${label}.type`) ? { type: optionalMime(item['type'], `${label}.type`)! } : {}),
      ...(optionalEnum(item['formFactor'], new Set(['narrow', 'wide']), `${label}.formFactor`) ? { formFactor: optionalEnum(item['formFactor'], new Set(['narrow', 'wide']), `${label}.formFactor`) as 'narrow' | 'wide' } : {}),
      ...(optionalText(item['label'], `${label}.label`) ? { label: optionalText(item['label'], `${label}.label`)! } : {})
    });
  }));
}
function normalizeShortcuts(value: unknown): readonly PWAShortcutConfig[] {
  if (!Array.isArray(value)) throw new TypeError('VX PWA shortcuts must be an array.');
  return Object.freeze(value.map((item, index) => {
    const label = `shortcuts[${index}]`;
    if (!record(item)) throw new TypeError(`VX PWA ${label} must be an object.`);
    allowedKeys(item, ['name', 'shortName', 'description', 'url', 'icons'], label);
    const name = optionalText(item['name'], `${label}.name`);
    if (!name) throw new TypeError(`VX PWA ${label}.name is required.`);
    const url = optionalPath(item['url'], `${label}.url`);
    if (!url) throw new TypeError(`VX PWA ${label}.url is required.`);
    return Object.freeze({
      name,
      url,
      ...(optionalText(item['shortName'], `${label}.shortName`) ? { shortName: optionalText(item['shortName'], `${label}.shortName`)! } : {}),
      ...(optionalText(item['description'], `${label}.description`) ? { description: optionalText(item['description'], `${label}.description`)! } : {}),
      ...(item['icons'] !== undefined ? { icons: normalizeIcons(item['icons']) === 'auto' ? Object.freeze([]) : normalizeIcons(item['icons']) as readonly PWAIconConfig[] } : {})
    });
  }));
}
function freezeOptions(value: PWAResolvedConfig): PWAResolvedConfig { return Object.freeze({ ...value, serviceWorker: value.serviceWorker === false ? false : Object.freeze({ ...value.serviceWorker }), precache: value.precache === false ? false : Object.freeze({ ...value.precache, additionalAssets: Object.freeze([...value.precache.additionalAssets]) }), runtimeCache: value.runtimeCache === false ? false : Object.freeze({ rules: Object.freeze(value.runtimeCache.rules.map((rule) => Object.freeze({ ...rule }))) }), offline: value.offline === false ? false : Object.freeze({ ...value.offline, documents: value.offline.documents === false ? false : Object.freeze({ ...value.offline.documents }) }), push: value.push === false ? false : Object.freeze({ ...value.push }), notifications: value.notifications === false ? false : Object.freeze({ ...value.notifications }), background: value.background === false ? false : Object.freeze({ sync: value.background.sync === false ? false : Object.freeze({ ...value.background.sync }), periodicSync: value.background.periodicSync === false ? false : Object.freeze({ ...value.background.periodicSync }) }), displayOverride: Object.freeze([...value.displayOverride]), categories: Object.freeze([...value.categories]), ...(Array.isArray(value.icons) ? { icons: Object.freeze(value.icons.map((icon) => Object.freeze({ ...icon, purpose: Object.freeze([...(icon.purpose ?? [])]) }))) } : {}), ...(value.screenshots ? { screenshots: Object.freeze(value.screenshots.map((item) => Object.freeze({ ...item }))) } : {}), ...(value.shortcuts ? { shortcuts: Object.freeze(value.shortcuts.map((item) => Object.freeze({ ...item, ...(item.icons ? { icons: Object.freeze(item.icons.map((icon) => Object.freeze({ ...icon, purpose: Object.freeze([...(icon.purpose ?? [])]) }))) } : {}) }))) } : {}) }); }
function optionalBoolean(value: unknown, label: string): boolean | undefined { if (value === undefined) return undefined; if (typeof value !== 'boolean') throw new TypeError(`VX PWA option ${label} must be a boolean.`); return value; }
function optionalText(value: unknown, label: string): string | undefined { if (value === undefined) return undefined; if (typeof value !== 'string') throw new TypeError(`VX PWA option ${label} must be a string.`); const normalized=value.trim(); if (!normalized || normalized.length>2048 || /[\0\r\n]/.test(normalized)) throw new TypeError(`VX PWA option ${label} is invalid.`); return normalized; }
function optionalLanguage(value: unknown): string | undefined { const text=optionalText(value,'language'); if (text && !/^[A-Za-z]{2,8}(?:-[A-Za-z0-9]{1,8})*$/.test(text)) throw new TypeError('VX PWA language must be a BCP47-style language tag.'); return text; }
function optionalPath(value: unknown, label: string): string | undefined { if (value===undefined) return undefined; if (typeof value!=='string' || !value.startsWith('/') || value.startsWith('//') || value.includes('\\') || value.includes('#') || hasWhitespaceOrControl(value)) throw new TypeError(`VX PWA option ${label} must be a same-origin root-relative path without a fragment.`); const pathname=value.split('?',1)[0]!; if(pathname.split('/').some((segment)=>segment==='..')) throw new TypeError(`VX PWA option ${label} contains an unsafe path segment.`); return value; }
function requiredAssetPath(value: unknown, label: string): string { if (typeof value!=='string' || !value || value.startsWith('/') || value.includes('\\') || value.includes('\0') || /^(?:[a-z]+:)?\/\//i.test(value)) throw new TypeError(`VX PWA ${label} must be relative to the configured public directory.`); const normalized=value.replace(/^\.\//,''); if(normalized.split('/').some((segment)=>!segment||segment==='.'||segment==='..')) throw new TypeError(`VX PWA ${label} contains an unsafe path segment.`); return normalized; }
function optionalSizes(value: unknown, label: string): string | undefined { if(value===undefined) return undefined; if(typeof value!=='string' || !(value==='any' || /^(?:\d+x\d+)(?:\s+\d+x\d+)*$/i.test(value))) throw new TypeError(`VX PWA ${label} must be 'any' or space-separated WIDTHxHEIGHT values.`); return value; }
function optionalMime(value: unknown,label:string): string|undefined { if(value===undefined) return undefined; if(typeof value!=='string' || !/^image\/[A-Za-z0-9.+-]+$/i.test(value)) throw new TypeError(`VX PWA ${label} must be an image MIME type.`); return value.toLowerCase(); }
function optionalEnum(value: unknown, allowed: ReadonlySet<string>, label: string): string|undefined { if(value===undefined) return undefined; if(typeof value!=='string' || !allowed.has(value)) throw new TypeError(`VX PWA option ${label} has unsupported value '${String(value)}'.`); return value; }
function optionalEnumArray(value: unknown, allowed: ReadonlySet<string>, label: string): readonly string[]|undefined { if(value===undefined) return undefined; if(!Array.isArray(value) || value.length>32) throw new TypeError(`VX PWA option ${label} must be an array.`); const output=value.map((item)=>{ if(typeof item!=='string'||!allowed.has(item)) throw new TypeError(`VX PWA option ${label} contains unsupported value '${String(item)}'.`); return item; }); return Object.freeze([...new Set(output)]); }
function optionalTextArray(value: unknown,label:string): readonly string[]|undefined { if(value===undefined) return undefined; if(!Array.isArray(value)||value.length>64) throw new TypeError(`VX PWA option ${label} must be an array.`); return Object.freeze([...new Set(value.map((item)=>{const text=optionalText(item,label); if(!text) throw new TypeError(`VX PWA option ${label} contains an empty value.`); return text;}))].sort()); }
function allowedKeys(value: Record<string, unknown>, keys: readonly string[], label:string): void { const allowed=new Set(keys); for(const key of Object.keys(value)) if(!allowed.has(key)) throw new Error(`VX_PWA_UNKNOWN_OPTION: Unknown ${label} option '${key}'.`); }
function record(value: unknown): value is Record<string, unknown> { return !!value && typeof value==='object' && !Array.isArray(value); }
