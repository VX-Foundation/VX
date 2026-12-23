import {
  PWA_OFFLINE_ARTIFACT,
  PWA_OFFLINE_HREF,
  type PWAOfflineArtifact
} from './contract.js';

interface BuildResultLike {
  offline?: Readonly<{
    schema?: unknown;
    version?: unknown;
    revision?: unknown;
    fallback?: unknown;
    strategy?: unknown;
    documents?: unknown;
  }>;
}

/** Reads the framework-owned P5 offline-navigation summary from the completed build result. */
export function resolvePWAOfflineArtifact(buildResult: unknown): PWAOfflineArtifact | undefined {
  if (!buildResult || typeof buildResult !== 'object' || Array.isArray(buildResult)) return undefined;
  const offline = (buildResult as BuildResultLike).offline;
  if (!offline) return undefined;
  if (offline.schema !== 'vx.offline' || offline.version !== 2) throw new Error('VX_PWA_OFFLINE_ARTIFACT_INVALID: Bundler returned an invalid P5 offline contract.');
  if (typeof offline.revision !== 'string' || !/^sha256:[a-f0-9]{64}$/.test(offline.revision)) throw new Error('VX_PWA_OFFLINE_ARTIFACT_INVALID: Offline revision is invalid.');
  if (typeof offline.fallback !== 'string' || !offline.fallback.startsWith('/')) throw new Error('VX_PWA_OFFLINE_ARTIFACT_INVALID: Offline fallback is invalid.');
  if (offline.strategy !== 'network-first') throw new Error('VX_PWA_OFFLINE_ARTIFACT_INVALID: Offline strategy is invalid.');
  return Object.freeze({
    href: PWA_OFFLINE_HREF,
    descriptorArtifact: PWA_OFFLINE_ARTIFACT,
    revision: offline.revision,
    fallback: offline.fallback,
    strategy: 'network-first',
    documents: offline.documents !== false
  });
}
