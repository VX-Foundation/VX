import type { Integration } from '@vx-foundation/types';
import { normalizePWAOptions } from './config.js';
import {
  PWA_FOUNDATION_ARTIFACT, PWA_MANIFEST_ARTIFACT, PWA_MANIFEST_HREF, PWA_PACKAGE_VERSION, PWA_PLUGIN_NAME,
  type PWAOptions
} from './contract.js';
import { createPWAFoundationArtifact, serializePWAFoundationArtifact } from './foundation.js';
import { createPWAManifest, snapshotPWAConfig, type PWAConfigSnapshot } from './manifest.js';
import { createPWAServiceWorkerPlan, type PWAServiceWorkerPlan } from './service-worker.js';
import { resolvePWAPrecacheArtifact } from './precache.js';
import { resolvePWARuntimeCacheArtifact } from './runtime-cache.js';
import { resolvePWAOfflineArtifact } from './offline.js';
import { resolvePWAUpdateArtifact } from './updates.js';
import { resolvePWASecurityArtifact } from './security.js';

export { pwa, pwaGrant } from './config.js';
export * from './contract.js';

export default function pwaIntegration(options: PWAOptions = {}): Integration {
  const resolved = normalizePWAOptions(options);
  let configSnapshot: PWAConfigSnapshot = Object.freeze({ publicDir: 'public' });
  let serviceWorkerPlan: PWAServiceWorkerPlan | undefined;
  return {
    name: PWA_PLUGIN_NAME,
    manifest: {
      manifestVersion: 1,
      name: PWA_PLUGIN_NAME,
      version: PWA_PACKAGE_VERSION,
      apiVersion: '1',
      framework: '>=0.2.0 <2.0.0',
      capabilities: ['build', 'emit-file', 'document-metadata', 'service-worker'],
      permissions: ['write-output'],
      deterministic: true,
      cacheVersion: 'pwa-security-storage-governance-v1'
    },
    setup(context) {
      if (!resolved.enabled) {
        context.addDiagnostic({ code: 'VX_PWA_DISABLED', severity: 'info', message: 'The optional VX PWA integration is configured but disabled.' });
        return;
      }
      context.addDiagnostic({ code: 'VX_PWA_RUNTIME_CACHE_ACTIVE', severity: 'info', message: resolved.serviceWorker === false ? 'VX PWA is active with serviceWorker:false; manifest/icons remain enabled while service-worker ownership, precache, runtime caching and offline navigation are disabled by project configuration.' : resolved.runtimeCache === false ? 'VX PWA Service Worker remains active with runtimeCache:false; P3 precache behavior is preserved when enabled.' : 'VX PWA Runtime Cache Policies (P4) are active for safe same-origin subresources. Navigation is handled only when the explicit P5 offline contract is enabled.' });
      context.addDiagnostic({ code: resolved.offline === false ? 'VX_PWA_OFFLINE_DISABLED' : 'VX_PWA_OFFLINE_ACTIVE', severity: 'info', message: resolved.serviceWorker === false ? 'VX PWA Offline / Router is disabled because serviceWorker:false is configured.' : resolved.offline === false ? 'VX PWA Offline / Router (P5) is available but disabled. P4 subresource runtime-cache behavior remains unchanged.' : `VX PWA Offline / Router (P5) is active with explicit fallback '${resolved.offline.fallback}'. Navigation uses network-first ownership with a safe offline fallback.` });
      context.addDiagnostic({ code: resolved.updates === false ? 'VX_PWA_UPDATES_DISABLED' : 'VX_PWA_UPDATES_ACTIVE', severity: 'info', message: resolved.serviceWorker === false ? 'VX PWA Update Lifecycle is disabled because serviceWorker:false is configured.' : resolved.updates === false ? 'VX PWA Update Lifecycle (P6) is disabled by project configuration; stale VX PWA cache revisions remain preserved.' : `VX PWA Update Lifecycle (P6) is active with strategy '${resolved.updates.strategy}', revision-gated activation and coordinated multi-tab cleanup.` });
      context.addDiagnostic({ code: 'VX_PWA_INSTALLABILITY_ACTIVE', severity: 'info', message: 'VX PWA Installability (P7) is available through @vx-foundation/pwa/client. VX captures browser-provided install capability but never opens install UI until application code explicitly calls pwa.install().' });
      context.addDiagnostic({ code: resolved.push === false ? 'VX_PWA_PUSH_DISABLED' : 'VX_PWA_PUSH_ACTIVE', severity: 'info', message: resolved.serviceWorker === false ? 'VX PWA Push (P8) is disabled because serviceWorker:false is configured.' : resolved.push === false ? 'VX PWA Push (P8) is available through @vx-foundation/pwa/push but disabled by default. VX does not subscribe, request permission, persist subscriptions or send push messages automatically.' : 'VX PWA Push (P8) is active for browser subscription lifecycle only. Application code owns opt-in subscription and the application backend owns persistence, reconciliation and delivery.' });
      context.addDiagnostic({ code: resolved.notifications === false ? 'VX_PWA_NOTIFICATIONS_DISABLED' : 'VX_PWA_NOTIFICATIONS_ACTIVE', severity: 'info', message: resolved.serviceWorker === false ? 'VX PWA Notifications (P8) are disabled because serviceWorker:false is configured.' : resolved.notifications === false ? 'VX PWA Notifications (P8) are available through @vx-foundation/pwa/notifications but disabled by default. VX never requests notification permission automatically.' : 'VX PWA Notifications (P8) are active. Permission UI remains application-explicit and persistent notification presentation is delegated to the framework-owned Service Worker.' });
      context.addDiagnostic({ code: resolved.serviceWorker === false ? 'VX_PWA_SECURITY_STORAGE_DISABLED' : 'VX_PWA_SECURITY_STORAGE_ACTIVE', severity: 'info', message: resolved.serviceWorker === false ? 'VX PWA Security & Storage Governance (P10) is disabled because serviceWorker:false is configured.' : 'VX PWA Security & Storage Governance (P10) is mandatory for the framework-owned worker: same-origin ownership, script fingerprint verification, fail-closed private-response caching, normalized cache keys, scoped storage registries, integrity checks, budgets and explicit purge are active.' });
      context.addDiagnostic({ code: resolved.background === false ? 'VX_PWA_BACKGROUND_DISABLED' : 'VX_PWA_BACKGROUND_ACTIVE', severity: 'info', message: resolved.serviceWorker === false ? 'VX PWA Background Capabilities (P9) are disabled because serviceWorker:false is configured.' : resolved.background === false ? 'VX PWA Background Capabilities (P9) are available through @vx-foundation/pwa/background but disabled by default. Runtime availability is always feature-detected.' : `VX PWA Background Capabilities (P9) are gated and active: sync=${resolved.background.sync !== false}, periodicSync=${resolved.background.periodicSync !== false}. Every enabled capability requires fallback:'foreground'.` });
      context.addDiagnostic({ code: 'VX_PWA_PRODUCTION_DEPLOYMENT_POLICY_ACTIVE', severity: 'info', message: 'VX PWA Production & Deployment (P13) is build-owned: official adapters emit the canonical Service Worker, manifest, PWA metadata and revisioned-asset Cache-Control contract when their platform supports static response headers. Post-deploy validation is available through @vx-foundation/pwa/deployment.' });
      context.registerHook('configResolved', (hook) => {
        configSnapshot = snapshotPWAConfig(hook.metadata['config']);
      });
      context.registerHook('devServerStart', () => {
        context.addDiagnostic({ code: 'VX_PWA_DEV_SERVICE_WORKER_DISABLED', severity: 'info', message: 'VX PWA does not register a service worker during vx dev. Production registration is build-owned so development HMR cannot be captured by a stale worker.' });
      });
      context.registerHook('buildStart', () => {
        context.registerDocumentLink({ rel: 'manifest', href: PWA_MANIFEST_HREF, ...(resolved.crossOrigin ? { crossOrigin: resolved.crossOrigin } : {}) });
        serviceWorkerPlan = createPWAServiceWorkerPlan(resolved, configSnapshot);
        if (serviceWorkerPlan) context.registerServiceWorker(serviceWorkerPlan.descriptor);
      });
      context.registerHook('buildEnd', (hook) => {
        const result = createPWAManifest(resolved, configSnapshot, hook.metadata['result']);
        for (const diagnostic of result.diagnostics) context.addDiagnostic(diagnostic);
        context.emitFile(PWA_MANIFEST_ARTIFACT, result.serialized);
        const plan = serviceWorkerPlan ?? createPWAServiceWorkerPlan(resolved, configSnapshot);
        const precache = resolvePWAPrecacheArtifact(hook.metadata['result']);
        const runtimeCache = resolvePWARuntimeCacheArtifact(hook.metadata['result']);
        const offline = resolvePWAOfflineArtifact(hook.metadata['result']);
        const updates = resolvePWAUpdateArtifact(hook.metadata['result']);
        const security = resolvePWASecurityArtifact(hook.metadata['result']);
        if (resolved.precache !== false && plan && !precache) throw new Error('VX_PWA_PRECACHE_ARTIFACT_MISSING: P3 expected the bundler to return a precache artifact.');
        if (resolved.runtimeCache !== false && plan && !runtimeCache) throw new Error('VX_PWA_RUNTIME_CACHE_ARTIFACT_MISSING: P4 expected the bundler to return a runtime-cache artifact.');
        if (resolved.offline !== false && plan && !offline) throw new Error('VX_PWA_OFFLINE_ARTIFACT_MISSING: P5 expected the bundler to return an offline artifact.');
        if (resolved.updates !== false && plan && !updates) throw new Error('VX_PWA_UPDATE_ARTIFACT_MISSING: P6 expected the bundler to return an update-lifecycle artifact.');
        if (plan && !security) throw new Error('VX_PWA_SECURITY_ARTIFACT_MISSING: P10 requires the bundler to return the security/storage governance artifact for every framework-owned Service Worker.');
        const artifact = createPWAFoundationArtifact(hook, result.artifact, plan?.artifact, resolved.serviceWorker === false, precache, resolved.serviceWorker !== false && resolved.precache === false, runtimeCache, resolved.serviceWorker !== false && resolved.runtimeCache === false, offline, resolved.serviceWorker !== false && resolved.offline === false, updates, resolved.serviceWorker !== false && resolved.updates === false, resolved.push !== false, resolved.notifications !== false, resolved.background !== false, security);
        context.emitFile(PWA_FOUNDATION_ARTIFACT, serializePWAFoundationArtifact(artifact));
      });
    }
  };
}
