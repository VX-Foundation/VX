import type { PluginHookContext } from '@vx-foundation/types';
import {
  PWA_CONTRACT_VERSION, PWA_FOUNDATION_CAPABILITIES, PWA_FOUNDATION_SCHEMA_VERSION,
  PWA_P1_CAPABILITIES, PWA_P2_CAPABILITIES, PWA_P3_CAPABILITIES, PWA_P3_PRECACHE_DISABLED_CAPABILITIES, PWA_P4_CAPABILITIES, PWA_P4_RUNTIME_CACHE_DISABLED_CAPABILITIES, PWA_P4_PRECACHE_DISABLED_CAPABILITIES, PWA_P4_PRECACHE_AND_RUNTIME_CACHE_DISABLED_CAPABILITIES, PWA_P4_SERVICE_WORKER_DISABLED_CAPABILITIES, PWA_PACKAGE_VERSION, PWA_PLUGIN_NAME, type PWAManifestArtifact, type PWAPrecacheArtifact, type PWARuntimeCacheArtifact, type PWAOfflineArtifact, type PWAUpdateArtifact, type PWASecurityArtifact, type PWAServiceWorkerArtifact, type PWAFoundationArtifact
} from './contract.js';
import { sha256Hex } from './sha256.js';

export function createPWAFoundationArtifact(
  hook: Pick<PluginHookContext, 'mode' | 'adapter' | 'targets'>,
  manifest?: PWAManifestArtifact,
  serviceWorker?: PWAServiceWorkerArtifact,
  serviceWorkerDisabled = false,
  precache?: PWAPrecacheArtifact,
  precacheDisabled = false,
  runtimeCache?: PWARuntimeCacheArtifact,
  runtimeCacheDisabled = false,
  offline?: PWAOfflineArtifact,
  offlineDisabled = false,
  updates?: PWAUpdateArtifact,
  updatesDisabled = false,
  pushActive = false,
  notificationsActive = false,
  backgroundActive = false,
  security?: PWASecurityArtifact
): PWAFoundationArtifact {
  const baseCapabilities = serviceWorker && runtimeCache
    ? (precache ? PWA_P4_CAPABILITIES : PWA_P4_PRECACHE_DISABLED_CAPABILITIES)
    : serviceWorker && runtimeCacheDisabled
      ? (precache ? PWA_P4_RUNTIME_CACHE_DISABLED_CAPABILITIES : PWA_P4_PRECACHE_AND_RUNTIME_CACHE_DISABLED_CAPABILITIES)
    : serviceWorker && precache
      ? PWA_P3_CAPABILITIES
      : serviceWorker && precacheDisabled
        ? PWA_P3_PRECACHE_DISABLED_CAPABILITIES
      : serviceWorker
        ? PWA_P2_CAPABILITIES
      : serviceWorkerDisabled && manifest
        ? PWA_P4_SERVICE_WORKER_DISABLED_CAPABILITIES
      : manifest
        ? PWA_P1_CAPABILITIES
        : PWA_FOUNDATION_CAPABILITIES;
  const p5Capabilities = offline ? Object.freeze({ ...baseCapabilities, offline: 'active' as const }) : (offlineDisabled || serviceWorkerDisabled) && manifest ? Object.freeze({ ...baseCapabilities, offline: 'disabled' as const }) : baseCapabilities;
  const p6Capabilities = updates ? Object.freeze({ ...p5Capabilities, updates: 'active' as const }) : (updatesDisabled || serviceWorkerDisabled) && manifest ? Object.freeze({ ...p5Capabilities, updates: 'disabled' as const }) : p5Capabilities;
  const capabilities = manifest ? Object.freeze({
    ...p6Capabilities,
    installability: 'active' as const,
    push: pushActive ? 'active' as const : 'disabled' as const,
    notifications: notificationsActive ? 'active' as const : 'disabled' as const,
    background: backgroundActive ? 'active' as const : 'disabled' as const,
    'security-storage': serviceWorker && security ? 'active' as const : serviceWorkerDisabled ? 'disabled' as const : 'planned' as const
  }) : p6Capabilities;
  const unsigned = Object.freeze({
    schema: 'vx.pwa.foundation' as const,
    schemaVersion: PWA_FOUNDATION_SCHEMA_VERSION,
    contractVersion: PWA_CONTRACT_VERSION,
    package: PWA_PLUGIN_NAME,
    packageVersion: PWA_PACKAGE_VERSION,
    phase: manifest ? (serviceWorker && security ? 'security-storage-governance' as const : backgroundActive ? 'background-capabilities' as const : pushActive || notificationsActive ? 'push-notifications' as const : 'installation-ux' as const) : 'foundation' as const,
    build: Object.freeze({
      mode: hook.mode ?? 'production',
      adapter: hook.adapter ?? null,
      targets: Object.freeze([...(hook.targets ?? [])].sort())
    }),
    capabilities,
    ...(manifest ? { manifest } : {}),
    ...(serviceWorker ? { serviceWorker } : {}),
    ...(precache ? { precache } : {}),
    ...(runtimeCache ? { runtimeCache } : {}),
    ...(offline ? { offline } : {}),
    ...(updates ? { updates } : {}),
    ...(security ? { security } : {}),
    fingerprintAlgorithm: 'sha256' as const
  });
  return Object.freeze({ ...unsigned, fingerprint: `sha256:${sha256Hex(canonicalize(unsigned))}` });
}

export function serializePWAFoundationArtifact(artifact: PWAFoundationArtifact): string {
  return `${JSON.stringify(artifact, null, 2)}\n`;
}

export function verifyPWAFoundationArtifact(artifact: PWAFoundationArtifact): boolean {
  const { fingerprint, ...unsigned } = artifact;
  return fingerprint === `sha256:${sha256Hex(canonicalize(unsigned))}`;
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
