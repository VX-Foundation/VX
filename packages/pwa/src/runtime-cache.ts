import {
  PWA_RUNTIME_CACHE_ARTIFACT,
  PWA_RUNTIME_CACHE_HREF,
  type PWARuntimeCacheArtifact,
  type PWARuntimeCacheResource
} from './contract.js';

interface BuildResultLike {
  runtimeCache?: Readonly<{
    schema?: unknown;
    version?: unknown;
    revision?: unknown;
    rules?: readonly Readonly<Record<string, unknown>>[];
  }>;
}

/** Reads the framework-owned P4 runtime-cache summary from the completed build result. */
export function resolvePWARuntimeCacheArtifact(buildResult: unknown): PWARuntimeCacheArtifact | undefined {
  if (!buildResult || typeof buildResult !== 'object' || Array.isArray(buildResult)) return undefined;
  const runtimeCache = (buildResult as BuildResultLike).runtimeCache;
  if (!runtimeCache) return undefined;
  if (runtimeCache.schema !== 'vx.runtime-cache' || runtimeCache.version !== 2) throw new Error('VX_PWA_RUNTIME_CACHE_ARTIFACT_INVALID: Bundler returned an invalid P4 runtime-cache contract.');
  if (typeof runtimeCache.revision !== 'string' || !/^sha256:[a-f0-9]{64}$/.test(runtimeCache.revision)) throw new Error('VX_PWA_RUNTIME_CACHE_ARTIFACT_INVALID: Runtime-cache revision is invalid.');
  if (!Array.isArray(runtimeCache.rules) || runtimeCache.rules.length < 1 || runtimeCache.rules.length > 5) throw new Error('VX_PWA_RUNTIME_CACHE_ARTIFACT_INVALID: Runtime-cache rules are invalid.');
  const resources = runtimeCache.rules.map((rule) => rule['resource']);
  if (resources.some((resource) => !['image', 'font', 'style', 'script', 'media'].includes(String(resource)))) throw new Error('VX_PWA_RUNTIME_CACHE_ARTIFACT_INVALID: Runtime-cache resource is invalid.');
  return Object.freeze({
    href: PWA_RUNTIME_CACHE_HREF,
    descriptorArtifact: PWA_RUNTIME_CACHE_ARTIFACT,
    revision: runtimeCache.revision,
    ruleCount: resources.length,
    resources: Object.freeze(resources as PWARuntimeCacheResource[])
  });
}
