import type { BuildMode, BuildTarget } from '@vx-foundation/types';

export const PWA_PLUGIN_NAME = '@vx-foundation/pwa' as const;
export const PWA_PACKAGE_VERSION = '0.2.0' as const;
export const PWA_CONTRACT_VERSION = 1 as const;
export const PWA_FOUNDATION_SCHEMA_VERSION = 1 as const;
export const PWA_FOUNDATION_ARTIFACT = 'vx.pwa.json' as const;
export const PWA_MANIFEST_ARTIFACT = 'client/manifest.webmanifest' as const;
export const PWA_MANIFEST_HREF = '/manifest.webmanifest' as const;
export const PWA_SERVICE_WORKER_ARTIFACT = 'client/vx-service-worker.js' as const;
export const PWA_SERVICE_WORKER_DESCRIPTOR_ARTIFACT = 'client/vx.service-worker.json' as const;
export const PWA_SERVICE_WORKER_HREF = '/vx-service-worker.js' as const;
export const PWA_PRECACHE_ARTIFACT = 'client/vx.precache.json' as const;
export const PWA_PRECACHE_HREF = '/vx.precache.json' as const;
export const PWA_RUNTIME_CACHE_ARTIFACT = 'client/vx.runtime-cache.json' as const;
export const PWA_RUNTIME_CACHE_HREF = '/vx.runtime-cache.json' as const;
export const PWA_OFFLINE_ARTIFACT = 'client/vx.offline.json' as const;
export const PWA_OFFLINE_HREF = '/vx.offline.json' as const;
export const PWA_UPDATES_ARTIFACT = 'client/vx.updates.json' as const;
export const PWA_UPDATES_HREF = '/vx.updates.json' as const;
export const PWA_SECURITY_ARTIFACT = 'client/vx.pwa-security.json' as const;
export const PWA_SECURITY_HREF = '/vx.pwa-security.json' as const;
export const PWA_DEPLOYMENT_ARTIFACT = 'client/vx.pwa-deployment.json' as const;
export const PWA_DEPLOYMENT_HREF = '/vx.pwa-deployment.json' as const;

export type PWACapability =
  | 'foundation'
  | 'manifest'
  | 'service-worker'
  | 'precache'
  | 'runtime-cache'
  | 'offline'
  | 'updates'
  | 'installability'
  | 'push'
  | 'notifications'
  | 'background'
  | 'security-storage';

export type PWACapabilityState = 'active' | 'planned' | 'disabled';
export type PWADisplayMode = 'fullscreen' | 'standalone' | 'minimal-ui' | 'browser';
export type PWAOrientation = 'any' | 'natural' | 'landscape' | 'portrait' | 'portrait-primary' | 'portrait-secondary' | 'landscape-primary' | 'landscape-secondary';
export type PWADirection = 'ltr' | 'rtl' | 'auto';
export type PWAIconPurpose = 'any' | 'maskable' | 'monochrome';
export type PWAServiceWorkerUpdateViaCache = 'none' | 'imports' | 'all';
export type PWAPrecacheStrategy = 'critical';
export type PWARuntimeCacheStrategy = 'network-only' | 'cache-only' | 'cache-first' | 'network-first' | 'stale-while-revalidate';
export type PWARuntimeCacheResource = 'image' | 'font' | 'style' | 'script' | 'media';
export type PWAOfflineNavigationStrategy = 'network-first';
export type PWAUpdateStrategy = 'prompt' | 'on-reload' | 'automatic-safe' | 'manual';
export type PWAPushMode = 'user-visible';
export type PWABackgroundFallback = 'foreground';

export interface PWARuntimeCacheRuleConfig {
  strategy?: PWARuntimeCacheStrategy;
  maxEntries?: number;
  maxBytes?: number;
  maxResponseBytes?: number;
  maxAgeSeconds?: number;
  /** Only used by network-first. Bounds how long the worker waits before attempting a cached response. */
  networkTimeoutMs?: number;
}

export interface PWARuntimeCacheConfig {
  images?: false | PWARuntimeCacheRuleConfig;
  fonts?: false | PWARuntimeCacheRuleConfig;
  styles?: false | PWARuntimeCacheRuleConfig;
  scripts?: false | PWARuntimeCacheRuleConfig;
  media?: false | PWARuntimeCacheRuleConfig;
}

export interface PWAOfflineConfig {
  /** Exact VX route used when a same-origin navigation cannot reach the network or an eligible cached document. */
  fallback: string;
  /** P5 intentionally supports only network-first navigation ownership. */
  strategy?: PWAOfflineNavigationStrategy;
  /** Optional timeout before the worker falls back to an eligible cached document/fallback route. */
  networkTimeoutMs?: number;
  /** Persist successful public HTML navigations for exact-path offline reuse. Defaults to false. */
  documents?: boolean | {
    maxEntries?: number;
    maxBytes?: number;
    maxDocumentBytes?: number;
    maxAgeSeconds?: number;
  };
}


export interface PWAPushConfig {
  /** P8 supports only user-visible Push API subscriptions. Defaults to user-visible. */
  mode?: PWAPushMode;
}

export interface PWANotificationsConfig {
  /** Maximum UTF-8 bytes accepted by the strict VX push-notification envelope parser. */
  maxPushPayloadBytes?: number;
}

export interface PWABackgroundCapabilityConfig {
  /** Explicit capability gate. A fallback remains mandatory when enabled. */
  enabled?: boolean;
  /** P9 intentionally supports only foreground fallback when the browser capability is unavailable. */
  fallback: PWABackgroundFallback;
}

export interface PWABackgroundConfig {
  /** One-shot Background Sync. Disabled unless explicitly enabled. */
  sync?: false | PWABackgroundCapabilityConfig;
  /** Experimental Periodic Background Sync. Disabled unless explicitly enabled. */
  periodicSync?: false | PWABackgroundCapabilityConfig;
}

export interface PWAUpdateConfig {
  /** Default is prompt. No strategy uses clients.claim(); activation always requires the exact waiting revision. */
  strategy?: PWAUpdateStrategy;
  /** Bounds multi-tab revision probes before cleanup is deferred. */
  coordinationTimeoutMs?: number;
}

export interface PWAPrecacheConfig {
  /** P3 intentionally precaches only the browser critical graph plus explicitly named local assets. */
  strategy?: PWAPrecacheStrategy;
  /** Exact same-origin public URLs. They are resolved to preferred immutable Asset Manifest outputs. */
  additionalAssets?: readonly string[];
  /** Hard build-time budgets. The build fails closed instead of silently dropping entries. */
  maxEntries?: number;
  maxBytes?: number;
  maxAssetBytes?: number;
}

export interface PWAServiceWorkerConfig {
  /** Defaults to the resolved Web App Manifest scope. Broader-than-manifest scopes are rejected. */
  scope?: string;
  /** Defaults to 'none' so service-worker update checks do not trust an HTTP-cached script. */
  updateViaCache?: PWAServiceWorkerUpdateViaCache;
}

export interface PWAIconConfig {
  /** Path relative to the configured public directory. Remote icons are intentionally unsupported in P1. */
  src: string;
  sizes?: string;
  type?: string;
  purpose?: readonly PWAIconPurpose[];
}

export interface PWAImageResourceConfig {
  src: string;
  sizes?: string;
  type?: string;
  formFactor?: 'narrow' | 'wide';
  label?: string;
}

export interface PWAShortcutConfig {
  name: string;
  shortName?: string;
  description?: string;
  url: string;
  icons?: readonly PWAIconConfig[];
}

export interface PWAOptions {
  /** Explicitly disables an otherwise configured PWA integration. Defaults to true. */
  enabled?: boolean;
  /** Application name. Defaults to seo.siteName, then seo.title. */
  name?: string;
  shortName?: string;
  description?: string;
  id?: string;
  startUrl?: string;
  scope?: string;
  display?: PWADisplayMode;
  displayOverride?: readonly PWADisplayMode[];
  orientation?: PWAOrientation;
  themeColor?: string;
  backgroundColor?: string;
  language?: string;
  direction?: PWADirection;
  categories?: readonly string[];
  /** Auto discovers local PWA/favicon candidates, or accepts explicit public-relative local assets. */
  icons?: 'auto' | readonly PWAIconConfig[];
  screenshots?: readonly PWAImageResourceConfig[];
  shortcuts?: readonly PWAShortcutConfig[];
  /** Credentials mode for the document <link rel="manifest">. Defaults to no crossorigin attribute. */
  crossOrigin?: 'anonymous' | 'use-credentials';
  /** Service-worker ownership is enabled by default in P2; set false to keep manifest-only behavior. */
  serviceWorker?: boolean | PWAServiceWorkerConfig;
  /** P3 precaches the final critical Asset Graph by default. Set false to retain the P2 network-only worker. */
  precache?: boolean | PWAPrecacheConfig;
  /** P4 runtime caching for safe same-origin subresources. Navigation and generic fetch/API traffic are excluded. */
  runtimeCache?: boolean | PWARuntimeCacheConfig;
  /** P5 offline navigation. Requires an explicit public VX fallback route and remains opt-in. */
  offline?: false | PWAOfflineConfig;
  /** P6 coordinated waiting-worker activation and stale-cache cleanup. Enabled by default with strategy 'prompt'. */
  updates?: boolean | PWAUpdateConfig;
  /** P8 Push API lifecycle. Optional and disabled by default; requires Service Worker ownership. */
  push?: boolean | PWAPushConfig;
  /** P8 persistent Notifications API lifecycle. Optional and disabled by default; requires Service Worker ownership. */
  notifications?: boolean | PWANotificationsConfig;
  /** P9 gated background capabilities. Disabled by default; each enabled capability requires foreground fallback. */
  background?: false | PWABackgroundConfig;
}

export interface PWAResolvedConfig {
  enabled: boolean;
  name?: string;
  shortName?: string;
  description?: string;
  id?: string;
  startUrl?: string;
  scope?: string;
  display: PWADisplayMode;
  displayOverride: readonly PWADisplayMode[];
  orientation?: PWAOrientation;
  themeColor?: string;
  backgroundColor?: string;
  language?: string;
  direction?: PWADirection;
  categories: readonly string[];
  icons: 'auto' | readonly PWAIconConfig[];
  screenshots?: readonly PWAImageResourceConfig[];
  shortcuts?: readonly PWAShortcutConfig[];
  crossOrigin?: 'anonymous' | 'use-credentials';
  serviceWorker: false | Readonly<{ scope?: string; updateViaCache: PWAServiceWorkerUpdateViaCache }>;
  precache: false | Readonly<{
    strategy: PWAPrecacheStrategy;
    additionalAssets: readonly string[];
    maxEntries: number;
    maxBytes: number;
    maxAssetBytes: number;
  }>;
  runtimeCache: false | Readonly<{ rules: readonly Readonly<{
    resource: PWARuntimeCacheResource;
    strategy: PWARuntimeCacheStrategy;
    maxEntries: number;
    maxBytes: number;
    maxResponseBytes: number;
    maxAgeSeconds: number;
    networkTimeoutMs?: number;
  }>[] }>;
  offline: false | Readonly<{
    fallback: string;
    strategy: PWAOfflineNavigationStrategy;
    networkTimeoutMs: number;
    documents: false | Readonly<{ maxEntries: number; maxBytes: number; maxDocumentBytes: number; maxAgeSeconds: number }>;
  }>;
  updates: false | Readonly<{ strategy: PWAUpdateStrategy; coordinationTimeoutMs: number }>;
  push: false | Readonly<{ mode: PWAPushMode }>;
  notifications: false | Readonly<{ maxPushPayloadBytes: number }>;
  background: false | Readonly<{
    sync: false | Readonly<{ enabled: true; fallback: PWABackgroundFallback }>;
    periodicSync: false | Readonly<{ enabled: true; fallback: PWABackgroundFallback }>;
  }>;
}

/** Compatibility alias retained for P0 documentation/API consumers. */
export type ResolvedPWAOptions = PWAResolvedConfig;

export interface PWAFoundationBuildDescriptor {
  mode: BuildMode;
  adapter: string | null;
  targets: readonly BuildTarget[];
}

export interface PWAManifestArtifact {
  href: typeof PWA_MANIFEST_HREF;
  fingerprintAlgorithm: 'sha256';
  fingerprint: string;
  iconCount: number;
  maskableIconCount: number;
  startUrl: string;
  scope: string;
}

export interface PWAPrecacheArtifact {
  href: typeof PWA_PRECACHE_HREF;
  descriptorArtifact: typeof PWA_PRECACHE_ARTIFACT;
  strategy: PWAPrecacheStrategy;
  revision: string;
  cacheName: string;
  entryCount: number;
  totalBytes: number;
  maxEntries: number;
  maxBytes: number;
  maxAssetBytes: number;
}

export interface PWAServiceWorkerArtifact {
  href: typeof PWA_SERVICE_WORKER_HREF;
  descriptorArtifact: typeof PWA_SERVICE_WORKER_DESCRIPTOR_ARTIFACT;
  scope: string;
  type: 'classic';
  updateViaCache: PWAServiceWorkerUpdateViaCache;
  revision: string;
}

export interface PWARuntimeCacheArtifact {
  href: typeof PWA_RUNTIME_CACHE_HREF;
  descriptorArtifact: typeof PWA_RUNTIME_CACHE_ARTIFACT;
  revision: string;
  ruleCount: number;
  resources: readonly PWARuntimeCacheResource[];
}

export interface PWAOfflineArtifact {
  href: typeof PWA_OFFLINE_HREF;
  descriptorArtifact: typeof PWA_OFFLINE_ARTIFACT;
  revision: string;
  fallback: string;
  strategy: PWAOfflineNavigationStrategy;
  documents: boolean;
}

export interface PWAUpdateArtifact {
  href: typeof PWA_UPDATES_HREF;
  descriptorArtifact: typeof PWA_UPDATES_ARTIFACT;
  revision: string;
  strategy: PWAUpdateStrategy;
  coordinationTimeoutMs: number;
  registryCacheName: string;
}

export interface PWASecurityArtifact {
  href: typeof PWA_SECURITY_HREF;
  descriptorArtifact: typeof PWA_SECURITY_ARTIFACT;
  schemaVersion: 1;
  scope: string;
  scopeFingerprint: string;
  effectiveRevision: string;
  scriptFingerprint: string;
  maxManagedCaches: number;
  maxManagedBytes: number;
  privateResponses: 'deny';
  vary: 'empty-only';
  cacheKey: 'origin-plus-canonical-path';
  migration: 'scope-registry-plus-fingerprinted-cache-names';
  purge: 'explicit-current-scope-registry';
}


export interface PWADeploymentArtifact {
  schema: 'vx.pwa-deployment';
  version: 1;
  adapter: string;
  serviceWorker: false | Readonly<{ href: '/vx-service-worker.js'; cacheControl: 'no-cache' }>;
  manifest: Readonly<{ href: '/manifest.webmanifest'; cacheControl: 'public, max-age=0, must-revalidate' }>;
  immutableAssets: Readonly<{ pattern: '/assets/*'; cacheControl: 'public, max-age=31536000, immutable'; samples: readonly string[] }>;
  metadata: Readonly<{ cacheControl: 'no-cache'; paths: readonly string[] }>;
  defaultStatic: Readonly<{ cacheControl: 'public, max-age=0, must-revalidate' }>;
  rules: readonly Readonly<{ kind: 'service-worker' | 'manifest' | 'metadata' | 'immutable-assets' | 'default-static'; pattern: string; cacheControl: string; required: boolean; rationale: string }>[];
  immutableAssetCount: number;
  validation: Readonly<{ mode: 'fail-closed'; serviceWorker: 'exact-no-cache' | 'not-applicable'; manifest: 'revalidate'; revisionedAssets: 'long-lived-immutable'; metadata: 'no-cache' }>;
}

export interface PWAFoundationArtifact {
  schema: 'vx.pwa.foundation';
  schemaVersion: typeof PWA_FOUNDATION_SCHEMA_VERSION;
  contractVersion: typeof PWA_CONTRACT_VERSION;
  package: typeof PWA_PLUGIN_NAME;
  packageVersion: typeof PWA_PACKAGE_VERSION;
  phase: 'foundation' | 'manifest-icons' | 'service-worker-ownership' | 'precache-asset-graph' | 'runtime-cache-policies' | 'offline-router' | 'update-lifecycle' | 'installation-ux' | 'push-notifications' | 'background-capabilities' | 'security-storage-governance';
  build: PWAFoundationBuildDescriptor;
  capabilities: Readonly<Record<PWACapability, PWACapabilityState>>;
  manifest?: PWAManifestArtifact;
  serviceWorker?: PWAServiceWorkerArtifact;
  precache?: PWAPrecacheArtifact;
  runtimeCache?: PWARuntimeCacheArtifact;
  offline?: PWAOfflineArtifact;
  updates?: PWAUpdateArtifact;
  security?: PWASecurityArtifact;
  fingerprintAlgorithm: 'sha256';
  fingerprint: string;
}

export interface PWAWebAppManifestIcon {
  src: string;
  sizes: string;
  type?: string;
  purpose?: string;
}
export interface PWAWebAppManifestScreenshot {
  src: string;
  sizes: string;
  type?: string;
  form_factor?: 'narrow' | 'wide';
  label?: string;
}
export interface PWAWebAppManifestShortcut {
  name: string;
  short_name?: string;
  description?: string;
  url: string;
  icons?: readonly PWAWebAppManifestIcon[];
}
export interface PWAWebAppManifest {
  id: string;
  name: string;
  short_name: string;
  description?: string;
  start_url: string;
  scope: string;
  display: PWADisplayMode;
  display_override?: readonly PWADisplayMode[];
  orientation?: PWAOrientation;
  theme_color?: string;
  background_color?: string;
  icons: readonly PWAWebAppManifestIcon[];
  screenshots?: readonly PWAWebAppManifestScreenshot[];
  shortcuts?: readonly PWAWebAppManifestShortcut[];
  categories?: readonly string[];
  lang?: string;
  dir?: PWADirection;
}

export const PWA_FOUNDATION_CAPABILITIES: Readonly<Record<PWACapability, PWACapabilityState>> = Object.freeze({
  foundation: 'active',
  manifest: 'planned',
  'service-worker': 'planned',
  precache: 'planned',
  'runtime-cache': 'planned',
  offline: 'planned',
  updates: 'planned',
  installability: 'planned',
  push: 'planned',
  notifications: 'planned',
  background: 'planned',
  'security-storage': 'planned'
});

export const PWA_P1_CAPABILITIES: Readonly<Record<PWACapability, PWACapabilityState>> = Object.freeze({
  ...PWA_FOUNDATION_CAPABILITIES,
  manifest: 'active'
});

export const PWA_P2_CAPABILITIES: Readonly<Record<PWACapability, PWACapabilityState>> = Object.freeze({
  ...PWA_P1_CAPABILITIES,
  'service-worker': 'active'
});

export const PWA_P3_CAPABILITIES: Readonly<Record<PWACapability, PWACapabilityState>> = Object.freeze({
  ...PWA_P2_CAPABILITIES,
  precache: 'active'
});

export const PWA_P3_PRECACHE_DISABLED_CAPABILITIES: Readonly<Record<PWACapability, PWACapabilityState>> = Object.freeze({
  ...PWA_P2_CAPABILITIES,
  precache: 'disabled'
});

export const PWA_P4_CAPABILITIES: Readonly<Record<PWACapability, PWACapabilityState>> = Object.freeze({
  ...PWA_P3_CAPABILITIES,
  'runtime-cache': 'active'
});

export const PWA_P4_RUNTIME_CACHE_DISABLED_CAPABILITIES: Readonly<Record<PWACapability, PWACapabilityState>> = Object.freeze({
  ...PWA_P3_CAPABILITIES,
  'runtime-cache': 'disabled'
});

export const PWA_P4_PRECACHE_DISABLED_CAPABILITIES: Readonly<Record<PWACapability, PWACapabilityState>> = Object.freeze({
  ...PWA_P2_CAPABILITIES,
  precache: 'disabled',
  'runtime-cache': 'active'
});

export const PWA_P4_PRECACHE_AND_RUNTIME_CACHE_DISABLED_CAPABILITIES: Readonly<Record<PWACapability, PWACapabilityState>> = Object.freeze({
  ...PWA_P2_CAPABILITIES,
  precache: 'disabled',
  'runtime-cache': 'disabled'
});

export const PWA_P4_SERVICE_WORKER_DISABLED_CAPABILITIES: Readonly<Record<PWACapability, PWACapabilityState>> = Object.freeze({
  ...PWA_P1_CAPABILITIES,
  'service-worker': 'disabled',
  precache: 'disabled',
  'runtime-cache': 'disabled'
});

export const PWA_P2_SERVICE_WORKER_DISABLED_CAPABILITIES: Readonly<Record<PWACapability, PWACapabilityState>> = Object.freeze({
  ...PWA_P1_CAPABILITIES,
  'service-worker': 'disabled'
});

export const PWA_P5_CAPABILITIES: Readonly<Record<PWACapability, PWACapabilityState>> = Object.freeze({
  ...PWA_P4_CAPABILITIES,
  offline: 'active'
});

export const PWA_P5_OFFLINE_DISABLED_CAPABILITIES: Readonly<Record<PWACapability, PWACapabilityState>> = Object.freeze({
  ...PWA_P4_CAPABILITIES,
  offline: 'disabled'
});

export const PWA_P6_CAPABILITIES: Readonly<Record<PWACapability, PWACapabilityState>> = Object.freeze({
  ...PWA_P5_CAPABILITIES,
  updates: 'active'
});

export const PWA_P6_UPDATES_DISABLED_CAPABILITIES: Readonly<Record<PWACapability, PWACapabilityState>> = Object.freeze({
  ...PWA_P5_CAPABILITIES,
  updates: 'disabled'
});

export const PWA_P7_CAPABILITIES: Readonly<Record<PWACapability, PWACapabilityState>> = Object.freeze({
  ...PWA_P6_CAPABILITIES,
  installability: 'active'
});

export const PWA_P7_UPDATES_DISABLED_CAPABILITIES: Readonly<Record<PWACapability, PWACapabilityState>> = Object.freeze({
  ...PWA_P6_UPDATES_DISABLED_CAPABILITIES,
  installability: 'active'
});


export const PWA_P8_DISABLED_CAPABILITIES: Readonly<Record<PWACapability, PWACapabilityState>> = Object.freeze({
  ...PWA_P7_CAPABILITIES,
  push: 'disabled',
  notifications: 'disabled'
});

export const PWA_P8_PUSH_CAPABILITIES: Readonly<Record<PWACapability, PWACapabilityState>> = Object.freeze({
  ...PWA_P8_DISABLED_CAPABILITIES,
  push: 'active'
});

export const PWA_P8_NOTIFICATIONS_CAPABILITIES: Readonly<Record<PWACapability, PWACapabilityState>> = Object.freeze({
  ...PWA_P8_DISABLED_CAPABILITIES,
  notifications: 'active'
});

export const PWA_P8_CAPABILITIES: Readonly<Record<PWACapability, PWACapabilityState>> = Object.freeze({
  ...PWA_P8_DISABLED_CAPABILITIES,
  push: 'active',
  notifications: 'active'
});

export const PWA_P9_DISABLED_CAPABILITIES: Readonly<Record<PWACapability, PWACapabilityState>> = Object.freeze({
  ...PWA_P8_DISABLED_CAPABILITIES,
  background: 'disabled'
});

export const PWA_P9_CAPABILITIES: Readonly<Record<PWACapability, PWACapabilityState>> = Object.freeze({
  ...PWA_P8_DISABLED_CAPABILITIES,
  background: 'active'
});


export const PWA_P10_CAPABILITIES: Readonly<Record<PWACapability, PWACapabilityState>> = Object.freeze({
  ...PWA_P9_DISABLED_CAPABILITIES,
  'security-storage': 'active'
});

export const PWA_P10_SERVICE_WORKER_DISABLED_CAPABILITIES: Readonly<Record<PWACapability, PWACapabilityState>> = Object.freeze({
  ...PWA_P4_SERVICE_WORKER_DISABLED_CAPABILITIES,
  installability: 'active',
  push: 'disabled',
  notifications: 'disabled',
  background: 'disabled',
  'security-storage': 'disabled'
});
