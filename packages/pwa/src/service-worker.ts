import type { ServiceWorkerDescriptor } from '@vx-foundation/types';
import {
  PWA_CONTRACT_VERSION,
  PWA_PACKAGE_VERSION,
  PWA_PLUGIN_NAME,
  PWA_SERVICE_WORKER_DESCRIPTOR_ARTIFACT,
  PWA_SERVICE_WORKER_HREF,
  type PWAResolvedConfig,
  type PWAServiceWorkerArtifact
} from './contract.js';
import type { PWAConfigSnapshot } from './manifest.js';
import { sha256Hex } from './sha256.js';

export interface PWAServiceWorkerPlan {
  descriptor: ServiceWorkerDescriptor;
  artifact: PWAServiceWorkerArtifact;
}

/** Builds a declarative worker plan. Executable worker source is generated exclusively by the VX bundler. */
export function createPWAServiceWorkerPlan(config: PWAResolvedConfig, snapshot: PWAConfigSnapshot): PWAServiceWorkerPlan | undefined {
  if (config.serviceWorker === false) return undefined;
  const startUrl = config.startUrl ?? siteStartPath(snapshot.site) ?? '/';
  const manifestScope = config.scope ?? deriveScope(startUrl);
  const scope = config.serviceWorker.scope ?? manifestScope;
  if (!pathWithinScope(scope, manifestScope)) {
    throw new Error(`VX_PWA_SERVICE_WORKER_SCOPE_TOO_BROAD: serviceWorker.scope '${scope}' cannot be broader than manifest scope '${manifestScope}'.`);
  }
  if (!pathWithinScope(startUrl, scope)) {
    throw new Error(`VX_PWA_SERVICE_WORKER_START_URL_OUTSIDE_SCOPE: start URL '${startUrl}' must be controlled by serviceWorker.scope '${scope}'.`);
  }
  if (config.offline !== false && !pathWithinScope(config.offline.fallback, scope)) {
    throw new Error(`VX_PWA_OFFLINE_FALLBACK_OUTSIDE_SCOPE: offline fallback '${config.offline.fallback}' must be controlled by serviceWorker.scope '${scope}'.`);
  }

  const revisionSource = Object.freeze({
    contractVersion: PWA_CONTRACT_VERSION,
    package: PWA_PLUGIN_NAME,
    packageVersion: PWA_PACKAGE_VERSION,
    href: PWA_SERVICE_WORKER_HREF,
    scope,
    type: 'classic' as const,
    updateViaCache: config.serviceWorker.updateViaCache,
    lifecycle: 'security-storage-governance-p10' as const,
    security: Object.freeze({ sameOrigin: true, updateURL: PWA_SERVICE_WORKER_HREF, updateViaCache: 'none' as const, privateResponses: 'deny' as const, vary: 'empty-only' as const, cacheKey: 'origin-plus-canonical-path' as const, storageSchemaVersion: 1 }),
    ...(config.precache === false ? {} : { precache: config.precache }),
    ...(config.runtimeCache === false ? {} : { runtimeCache: config.runtimeCache }),
    ...(config.offline === false ? {} : { offline: config.offline }),
    ...(config.updates === false ? {} : { updates: config.updates }),
    ...(config.push === false ? {} : { push: config.push }),
    ...(config.notifications === false ? {} : { notifications: config.notifications }),
    ...(config.background === false ? {} : { background: config.background })
  });
  const revision = `sha256:${sha256Hex(canonicalize(revisionSource))}`;
  const descriptor: ServiceWorkerDescriptor = Object.freeze({
    src: PWA_SERVICE_WORKER_HREF,
    scope,
    type: 'classic',
    updateViaCache: config.serviceWorker.updateViaCache,
    revision,
    ...(config.precache === false ? {} : { precache: Object.freeze({
      strategy: config.precache.strategy,
      additionalAssets: Object.freeze([...config.precache.additionalAssets]),
      maxEntries: config.precache.maxEntries,
      maxBytes: config.precache.maxBytes,
      maxAssetBytes: config.precache.maxAssetBytes
    }) }),
    ...(config.runtimeCache === false ? {} : { runtimeCache: Object.freeze({ rules: Object.freeze(config.runtimeCache.rules.map((rule) => Object.freeze({ ...rule }))) }) }),
    ...(config.offline === false ? {} : { offline: Object.freeze({ ...config.offline, documents: config.offline.documents === false ? false : Object.freeze({ ...config.offline.documents }) }) }),
    ...(config.updates === false ? {} : { updates: Object.freeze({ ...config.updates }) }),
    ...(config.push === false ? {} : { push: Object.freeze({ ...config.push }) }),
    ...(config.notifications === false ? {} : { notifications: Object.freeze({ ...config.notifications }) }),
    ...(config.background === false ? {} : { background: Object.freeze({
      ...(config.background.sync === false ? {} : { sync: Object.freeze({ fallback: config.background.sync.fallback }) }),
      ...(config.background.periodicSync === false ? {} : { periodicSync: Object.freeze({ fallback: config.background.periodicSync.fallback }) })
    }) })
  });
  const artifact: PWAServiceWorkerArtifact = Object.freeze({
    href: PWA_SERVICE_WORKER_HREF,
    descriptorArtifact: PWA_SERVICE_WORKER_DESCRIPTOR_ARTIFACT,
    scope,
    type: 'classic',
    updateViaCache: config.serviceWorker.updateViaCache,
    revision
  });
  return Object.freeze({ descriptor, artifact });
}

function deriveScope(startUrl: string): string {
  const pathname = startUrl.split('?', 1)[0]!;
  if (pathname.endsWith('/')) return pathname;
  const slash = pathname.lastIndexOf('/');
  return slash <= 0 ? '/' : pathname.slice(0, slash + 1);
}
function pathWithinScope(pathValue: string, scope: string): boolean {
  const path = pathValue.split('?', 1)[0]!;
  const normalizedScope = scope.split('?', 1)[0]!;
  return path === normalizedScope || path.startsWith(normalizedScope.endsWith('/') ? normalizedScope : `${normalizedScope}/`);
}
function siteStartPath(site?: string): string | undefined {
  if (!site || !/^https?:\/\//i.test(site)) return undefined;
  const withoutOrigin = site.replace(/^https?:\/\/[^/]+/i, '');
  const path = (withoutOrigin.split(/[?#]/, 1)[0] || '/').replace(/\/+$/, '');
  return path && path !== '/' ? `${path}/` : '/';
}
function canonicalize(value: unknown): string {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return JSON.stringify(value);
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new TypeError('VX PWA canonical values require finite numbers.');
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) return `[${value.map(canonicalize).join(',')}]`;
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record).sort().map((key) => `${JSON.stringify(key)}:${canonicalize(record[key])}`).join(',')}}`;
  }
  throw new TypeError(`VX PWA cannot canonicalize ${typeof value}.`);
}
