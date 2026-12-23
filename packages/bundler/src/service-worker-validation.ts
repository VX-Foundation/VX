import type { ServiceWorkerDescriptor, ServiceWorkerPrecacheDescriptor } from '@vx-foundation/types';
import { validateRuntimeCacheDescriptor } from './runtime-cache.js';
import { validateOfflineDescriptor } from './offline.js';
import { validateUpdateDescriptor } from './updates.js';
import { boundedInteger, safePublicAssetPath, safeRootPath } from './service-workers.js';

const SHA256_REVISION = /^sha256:[a-f0-9]{64}$/;
const VX_SERVICE_WORKER_SRC = '/vx-service-worker.js';

export function validateServiceWorkers(input: readonly ServiceWorkerDescriptor[]): readonly ServiceWorkerDescriptor[] {
  if (!Array.isArray(input)) throw new TypeError('VX serviceWorkers must be an array.');
  if (input.length > 1) throw new Error('VX currently supports exactly one application-owned service worker.');
  return Object.freeze(input.map(validateServiceWorker));
}

function validateServiceWorker(value: ServiceWorkerDescriptor): ServiceWorkerDescriptor {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError('VX service-worker descriptor must be an object.');
  if (value.src !== VX_SERVICE_WORKER_SRC) throw new TypeError(`VX P2 service-worker src must be '${VX_SERVICE_WORKER_SRC}'.`);
  if (!safeRootPath(value.scope) || !value.scope.endsWith('/')) throw new TypeError('VX service-worker scope must be a root-relative directory path.');
  if (value.type !== 'classic') throw new TypeError(`VX service-worker type '${String(value.type)}' is unsupported.`);
  if (value.updateViaCache !== 'none') throw new TypeError(`VX_PWA_UPDATE_CACHE_POLICY_DENIED: VX P10 requires updateViaCache 'none'; received '${String(value.updateViaCache)}'.`);
  if (!SHA256_REVISION.test(value.revision)) throw new TypeError('VX service-worker revision must be a sha256 fingerprint.');
  return Object.freeze({
    src: value.src,
    scope: value.scope,
    type: 'classic',
    updateViaCache: value.updateViaCache,
    revision: value.revision,
    ...(value.precache ? { precache: validatePrecachePolicy(value.precache) } : {}),
    ...(value.runtimeCache ? { runtimeCache: validateRuntimeCacheDescriptor(value.runtimeCache) } : {}),
    ...(value.offline ? { offline: validateOfflineDescriptor(value.offline) } : {}),
    ...(value.updates ? { updates: validateUpdateDescriptor(value.updates) } : {}),
    ...(value.push ? { push: validatePushDescriptor(value.push) } : {}),
    ...(value.notifications ? { notifications: validateNotificationsDescriptor(value.notifications) } : {}),
    ...(value.background ? { background: validateBackgroundDescriptor(value.background) } : {})
  });
}

function validatePushDescriptor(value: NonNullable<ServiceWorkerDescriptor['push']>): NonNullable<ServiceWorkerDescriptor['push']> {
  if (!value || typeof value !== 'object' || Array.isArray(value) || value.mode !== 'user-visible') throw new TypeError('VX service-worker push.mode must be user-visible.');
  return Object.freeze({ mode: 'user-visible' });
}

function validateNotificationsDescriptor(value: NonNullable<ServiceWorkerDescriptor['notifications']>): NonNullable<ServiceWorkerDescriptor['notifications']> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError('VX service-worker notifications policy must be an object.');
  boundedInteger(value.maxPushPayloadBytes, 1024, 64 * 1024, 'notifications.maxPushPayloadBytes');
  return Object.freeze({ maxPushPayloadBytes: value.maxPushPayloadBytes });
}

function validateBackgroundDescriptor(value: NonNullable<ServiceWorkerDescriptor['background']>): NonNullable<ServiceWorkerDescriptor['background']> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError('VX service-worker background policy must be an object.');
  const sync = value.sync ? validateBackgroundCapability(value.sync, 'background.sync') : undefined;
  const periodicSync = value.periodicSync ? validateBackgroundCapability(value.periodicSync, 'background.periodicSync') : undefined;
  if (!sync && !periodicSync) throw new TypeError('VX service-worker background policy must enable sync and/or periodicSync.');
  return Object.freeze({ ...(sync ? { sync } : {}), ...(periodicSync ? { periodicSync } : {}) });
}

function validateBackgroundCapability(value: { fallback: 'foreground' }, label: string): Readonly<{ fallback: 'foreground' }> {
  if (!value || typeof value !== 'object' || Array.isArray(value) || value.fallback !== 'foreground') throw new TypeError(`VX service-worker ${label}.fallback must be foreground.`);
  return Object.freeze({ fallback: 'foreground' as const });
}

function validatePrecachePolicy(value: ServiceWorkerPrecacheDescriptor): ServiceWorkerPrecacheDescriptor {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError('VX service-worker precache policy must be an object.');
  if (value.strategy !== 'critical') throw new TypeError(`VX service-worker precache strategy '${String(value.strategy)}' is unsupported.`);
  if (!Array.isArray(value.additionalAssets) || value.additionalAssets.length > 256) throw new TypeError('VX service-worker additionalAssets must be an array with at most 256 entries.');
  const additionalAssets = Object.freeze([...new Set(value.additionalAssets.map((entry) => safePublicAssetPath(entry)))].sort());
  boundedInteger(value.maxEntries, 1, 4096, 'precache.maxEntries');
  boundedInteger(value.maxBytes, 1024, 512 * 1024 * 1024, 'precache.maxBytes');
  boundedInteger(value.maxAssetBytes, 1, 128 * 1024 * 1024, 'precache.maxAssetBytes');
  if (value.maxAssetBytes > value.maxBytes) throw new TypeError('VX service-worker precache.maxAssetBytes cannot exceed maxBytes.');
  return Object.freeze({ strategy: 'critical', additionalAssets, maxEntries: value.maxEntries, maxBytes: value.maxBytes, maxAssetBytes: value.maxAssetBytes });
}

