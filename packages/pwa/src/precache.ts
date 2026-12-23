import {
  PWA_PRECACHE_ARTIFACT,
  PWA_PRECACHE_HREF,
  type PWAPrecacheArtifact
} from './contract.js';

interface BuildResultLike {
  precache?: Readonly<{
    schema?: unknown;
    version?: unknown;
    strategy?: unknown;
    revision?: unknown;
    cacheName?: unknown;
    entryCount?: unknown;
    totalBytes?: unknown;
    budgets?: Readonly<Record<string, unknown>>;
  }>;
}

/** Reads the framework-owned P3 precache summary from the completed build result. */
export function resolvePWAPrecacheArtifact(buildResult: unknown): PWAPrecacheArtifact | undefined {
  if (!buildResult || typeof buildResult !== 'object' || Array.isArray(buildResult)) return undefined;
  const precache = (buildResult as BuildResultLike).precache;
  if (!precache) return undefined;
  if (precache.schema !== 'vx.precache' || precache.version !== 1 || precache.strategy !== 'critical') throw new Error('VX_PWA_PRECACHE_ARTIFACT_INVALID: Bundler returned an invalid P3 precache contract.');
  if (typeof precache.revision !== 'string' || !/^sha256:[a-f0-9]{64}$/.test(precache.revision)) throw new Error('VX_PWA_PRECACHE_ARTIFACT_INVALID: Precache revision is invalid.');
  if (typeof precache.cacheName !== 'string' || !/^vx-precache-[a-f0-9]{32}$/.test(precache.cacheName)) throw new Error('VX_PWA_PRECACHE_ARTIFACT_INVALID: Precache cacheName is invalid.');
  const budgets = precache.budgets;
  if (!budgets || typeof budgets !== 'object' || Array.isArray(budgets)) throw new Error('VX_PWA_PRECACHE_ARTIFACT_INVALID: Precache budgets are missing.');
  const entryCount = boundedInteger(precache.entryCount, 'entryCount');
  const totalBytes = boundedInteger(precache.totalBytes, 'totalBytes');
  const maxEntries = boundedInteger(budgets['maxEntries'], 'maxEntries');
  const maxBytes = boundedInteger(budgets['maxBytes'], 'maxBytes');
  const maxAssetBytes = boundedInteger(budgets['maxAssetBytes'], 'maxAssetBytes');
  if (entryCount > maxEntries || totalBytes > maxBytes || maxAssetBytes > maxBytes) throw new Error('VX_PWA_PRECACHE_ARTIFACT_INVALID: Precache summary violates its declared budgets.');
  return Object.freeze({
    href: PWA_PRECACHE_HREF,
    descriptorArtifact: PWA_PRECACHE_ARTIFACT,
    strategy: 'critical',
    revision: precache.revision,
    cacheName: precache.cacheName,
    entryCount,
    totalBytes,
    maxEntries,
    maxBytes,
    maxAssetBytes
  });
}

function boundedInteger(value: unknown, field: string): number {
  if (!Number.isSafeInteger(value) || (value as number) < 0) throw new Error(`VX_PWA_PRECACHE_ARTIFACT_INVALID: Precache ${field} must be a non-negative integer.`);
  return value as number;
}
