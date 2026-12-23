import {
  PWA_UPDATES_ARTIFACT,
  PWA_UPDATES_HREF,
  type PWAUpdateArtifact,
  type PWAUpdateStrategy
} from './contract.js';

interface BuildResultLike {
  updates?: Readonly<{
    schema?: unknown;
    version?: unknown;
    revision?: unknown;
    strategy?: unknown;
    coordinationTimeoutMs?: unknown;
    registryCacheName?: unknown;
  }>;
}

/** Reads the framework-owned P6 update-lifecycle summary from the completed build result. */
export function resolvePWAUpdateArtifact(buildResult: unknown): PWAUpdateArtifact | undefined {
  if (!buildResult || typeof buildResult !== 'object' || Array.isArray(buildResult)) return undefined;
  const updates = (buildResult as BuildResultLike).updates;
  if (!updates) return undefined;
  if (updates.schema !== 'vx.updates' || updates.version !== 1) throw new Error('VX_PWA_UPDATE_ARTIFACT_INVALID: Bundler returned an invalid P6 update contract.');
  if (typeof updates.revision !== 'string' || !/^sha256:[a-f0-9]{64}$/.test(updates.revision)) throw new Error('VX_PWA_UPDATE_ARTIFACT_INVALID: Update revision is invalid.');
  if (!['prompt', 'on-reload', 'automatic-safe', 'manual'].includes(String(updates.strategy))) throw new Error('VX_PWA_UPDATE_ARTIFACT_INVALID: Update strategy is invalid.');
  if (!Number.isSafeInteger(updates.coordinationTimeoutMs) || Number(updates.coordinationTimeoutMs) < 250 || Number(updates.coordinationTimeoutMs) > 10_000) throw new Error('VX_PWA_UPDATE_ARTIFACT_INVALID: Update coordination timeout is invalid.');
  if (typeof updates.registryCacheName !== 'string' || !updates.registryCacheName.startsWith('vx-update-registry-')) throw new Error('VX_PWA_UPDATE_ARTIFACT_INVALID: Update registry cache is invalid.');
  return Object.freeze({
    href: PWA_UPDATES_HREF,
    descriptorArtifact: PWA_UPDATES_ARTIFACT,
    revision: updates.revision,
    strategy: updates.strategy as PWAUpdateStrategy,
    coordinationTimeoutMs: Number(updates.coordinationTimeoutMs),
    registryCacheName: updates.registryCacheName
  });
}
