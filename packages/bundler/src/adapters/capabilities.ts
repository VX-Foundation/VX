import type { ApplicationGraph, RouteCachePolicy } from '@vx-foundation/router';
import type { AdapterConfig } from '@vx-foundation/types';
import type { AdapterCapabilities, AdapterCapabilityDecision, AdapterCapabilityDiagnostic, AdapterCapabilityReport, ExternalSharedCacheCapabilities, ResolvedAdapterCapabilities } from './types.js';

export function resolveAdapterCapabilities(adapter: AdapterCapabilities): ResolvedAdapterCapabilities {
  const backgroundTasks = adapter.backgroundTasks ?? defaultBackgroundTasks(adapter.name, adapter.runtime);
  return Object.freeze({
    name: adapter.name,
    targets: Object.freeze([...adapter.targets]),
    runtime: adapter.runtime,
    streaming: adapter.streaming,
    incrementalStaticRegeneration: adapter.incrementalStaticRegeneration,
    backgroundTasks,
    cache: Object.freeze({
      processLocal: adapter.cache?.processLocal ?? adapter.runtime !== 'static',
      sharedBackend: adapter.cache?.sharedBackend ?? false,
      atomicLeases: adapter.cache?.atomicLeases ?? false,
      strongConsistency: adapter.cache?.strongConsistency ?? adapter.cache?.sharedBackend ?? false,
      tagInvalidation: adapter.cache?.tagInvalidation ?? adapter.runtime !== 'static'
    })
  });
}

export function analyzeAdapterCompatibility(
  adapter: AdapterCapabilities,
  graph: ApplicationGraph,
  config: AdapterConfig
): AdapterCapabilityReport {
  const resolved = resolveAdapterCapabilities(adapter);
  const diagnostics: AdapterCapabilityDiagnostic[] = [];
  const streamingRoutes = graph.routes.filter((route) => route.policy.streaming === 'stream').map((route) => route.id);
  const incrementalRoutes = graph.routes.filter((route) => route.policy.generation.mode === 'incremental').map((route) => route.id);
  const swrRoutes = graph.routes.filter((route) => effectiveCache(route.policy.cache, route.policy.generation.mode).strategy === 'swr').map((route) => route.id);
  const cachedRoutes = graph.routes.filter((route) => effectiveCache(route.policy.cache, route.policy.generation.mode).strategy !== 'none').map((route) => route.id);

  if (streamingRoutes.length > 0 && !resolved.streaming) diagnostics.push(error('VX_ADAPTER_STREAMING_UNSUPPORTED', `Adapter '${resolved.name}' cannot preserve streaming semantics required by ${formatRoutes(streamingRoutes)}.`));
  if (incrementalRoutes.length > 0 && !resolved.incrementalStaticRegeneration) diagnostics.push(error('VX_ADAPTER_ISR_UNSUPPORTED', `Adapter '${resolved.name}' cannot preserve incremental generation required by ${formatRoutes(incrementalRoutes)}.`));
  if (swrRoutes.length > 0 && resolved.backgroundTasks === 'none') diagnostics.push(error('VX_ADAPTER_BACKGROUND_TASKS_UNSUPPORTED', `Adapter '${resolved.name}' cannot safely continue stale-while-revalidate work after the response for ${formatRoutes(swrRoutes)}.`));

  const topology = config.options?.['cacheTopology'];
  if (topology !== undefined && topology !== 'process' && topology !== 'shared') {
    diagnostics.push(error('VX_ADAPTER_CACHE_TOPOLOGY_INVALID', `Adapter option 'cacheTopology' must be 'process' or 'shared'.`));
  }
  const externalSharedCache = parseExternalSharedCache(config.options?.['externalSharedCache'], diagnostics);
  const sharedBackendAvailable = resolved.cache.sharedBackend || externalSharedCache !== undefined;
  const strongConsistency = (resolved.cache.sharedBackend && resolved.cache.strongConsistency) || externalSharedCache?.strongConsistency === true;
  const atomicLeases = (resolved.cache.sharedBackend && resolved.cache.atomicLeases) || externalSharedCache?.atomicLeases === true;
  const tagInvalidation = (resolved.cache.sharedBackend && resolved.cache.tagInvalidation) || externalSharedCache?.tagInvalidation === true;
  if (topology === 'shared' && !sharedBackendAvailable) {
    diagnostics.push(error('VX_ADAPTER_SHARED_CACHE_MISSING', `Adapter '${resolved.name}' does not provision a shared cache backend. Configure externalSharedCache with explicit capabilities and inject VX shared cache stores, or choose cacheTopology: 'process'.`));
  }
  if (topology === 'shared' && !strongConsistency) {
    diagnostics.push(error('VX_ADAPTER_SHARED_CACHE_CONSISTENCY_MISSING', `Shared Render Fabric cache requires strong transactional/read-after-write consistency; adapter '${resolved.name}' and the configured external backend do not guarantee it.`));
  }
  if (topology === 'shared' && !atomicLeases) {
    diagnostics.push(error('VX_ADAPTER_ATOMIC_LEASES_MISSING', `Shared cache topology requires atomic regeneration leases, which adapter '${resolved.name}' and the configured external backend do not guarantee.`));
  }
  if (topology === 'shared' && !tagInvalidation) {
    diagnostics.push(error('VX_ADAPTER_TAG_INVALIDATION_MISSING', `Shared Render Fabric cache requires indexed tag invalidation; adapter '${resolved.name}' and the configured external backend do not guarantee it.`));
  }
  if (cachedRoutes.length > 0 && isEphemeralRuntime(resolved.name) && topology !== 'shared') {
    diagnostics.push(warning('VX_ADAPTER_PROCESS_CACHE_EPHEMERAL', `Adapter '${resolved.name}' uses an ephemeral runtime; process-local render cache is an optimization only. Configure cacheTopology: 'shared' with an external SharedCacheBackend for cross-instance reuse.`));
  }

  const requirements = Object.freeze({
    streaming: streamingRoutes.length > 0,
    incrementalStaticRegeneration: incrementalRoutes.length > 0,
    backgroundTasks: swrRoutes.length > 0,
    statefulRenderCache: cachedRoutes.length > 0,
    sharedCache: topology === 'shared',
    atomicLeases: topology === 'shared',
    strongConsistency: topology === 'shared',
    tagInvalidation: topology === 'shared'
  });
  const cacheSource: AdapterCapabilityDecision['source'] = resolved.cache.sharedBackend ? 'adapter' : externalSharedCache ? 'external-cache' : 'runtime';
  const decisions: AdapterCapabilityDecision[] = [
    decision('streaming', requirements.streaming, resolved.streaming, 'adapter', streamingRoutes, resolved.streaming ? 'Adapter preserves streaming responses.' : 'Adapter does not preserve streaming responses.'),
    decision('incrementalStaticRegeneration', requirements.incrementalStaticRegeneration, resolved.incrementalStaticRegeneration, 'adapter', incrementalRoutes, resolved.incrementalStaticRegeneration ? 'Adapter implements VX incremental generation semantics.' : 'Adapter does not implement VX incremental generation semantics.'),
    decision('backgroundTasks', requirements.backgroundTasks, resolved.backgroundTasks !== 'none', 'adapter', swrRoutes, `Background task mode is '${resolved.backgroundTasks}'.`),
    decision('statefulRenderCache', requirements.statefulRenderCache, topology === 'shared' ? sharedBackendAvailable : resolved.cache.processLocal, topology === 'shared' ? cacheSource : 'runtime', cachedRoutes, topology === 'shared' ? 'Render cache is configured for cross-instance state.' : 'Render cache uses process-local runtime state.'),
    decision('sharedCache', requirements.sharedCache, sharedBackendAvailable, cacheSource, cachedRoutes, sharedBackendAvailable ? 'A shared cache backend is explicitly proven.' : 'No shared cache backend is proven.'),
    decision('atomicLeases', requirements.atomicLeases, atomicLeases, cacheSource, cachedRoutes, atomicLeases ? 'Regeneration leases are atomic across instances.' : 'Atomic cross-instance leases are unavailable.'),
    decision('strongConsistency', requirements.strongConsistency, strongConsistency, cacheSource, cachedRoutes, strongConsistency ? 'Shared cache consistency satisfies Render Fabric.' : 'Strong/read-after-write consistency is not guaranteed.'),
    decision('tagInvalidation', requirements.tagInvalidation, tagInvalidation, cacheSource, cachedRoutes, tagInvalidation ? 'Indexed tag invalidation is available.' : 'Indexed tag invalidation is unavailable.')
  ];
  if (cachedRoutes.length > 0 && isEphemeralRuntime(resolved.name) && topology !== 'shared') {
    const index = decisions.findIndex((entry) => entry.capability === 'statefulRenderCache');
    if (index >= 0) decisions[index] = Object.freeze({ ...decisions[index]!, status: 'warning', detail: 'Process-local cache is ephemeral in this runtime and is only an optimization.' });
  }

  return Object.freeze({
    version: 1,
    adapter: resolved,
    requirements,
    decisions: Object.freeze(decisions),
    diagnostics: Object.freeze(diagnostics)
  });
}

export function assertAdapterCompatibility(report: AdapterCapabilityReport): void {
  const failures = report.diagnostics.filter((diagnostic) => diagnostic.severity === 'error');
  if (failures.length === 0) return;
  throw new Error(failures.map((diagnostic) => `[${diagnostic.code}] ${diagnostic.message}`).join('\n'));
}

function decision(
  capability: AdapterCapabilityDecision['capability'],
  required: boolean,
  available: boolean,
  source: AdapterCapabilityDecision['source'],
  routes: readonly string[],
  detail: string
): AdapterCapabilityDecision {
  return Object.freeze({
    capability,
    required,
    available,
    status: required ? (available ? 'satisfied' : 'unsatisfied') : 'not-required',
    source,
    routes: Object.freeze([...routes]),
    detail
  });
}

function parseExternalSharedCache(value: unknown, diagnostics: AdapterCapabilityDiagnostic[]): ExternalSharedCacheCapabilities | undefined {
  if (value === undefined || value === false) return undefined;
  if (value === true) {
    diagnostics.push(error('VX_ADAPTER_EXTERNAL_CACHE_CAPABILITIES_REQUIRED', `externalSharedCache: true is not sufficient to prove distributed cache correctness. Declare { provider, strongConsistency: true, atomicLeases: true, tagInvalidation: true }.`));
    return undefined;
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    diagnostics.push(error('VX_ADAPTER_EXTERNAL_CACHE_INVALID', `externalSharedCache must be false or a capability object.`));
    return undefined;
  }
  const record = value as Readonly<Record<string, unknown>>;
  for (const name of ['strongConsistency', 'atomicLeases', 'tagInvalidation'] as const) {
    if (typeof record[name] !== 'boolean') diagnostics.push(error('VX_ADAPTER_EXTERNAL_CACHE_INVALID', `externalSharedCache.${name} must be boolean.`));
  }
  if (typeof record['strongConsistency'] !== 'boolean' || typeof record['atomicLeases'] !== 'boolean' || typeof record['tagInvalidation'] !== 'boolean') return undefined;
  return Object.freeze({
    ...(typeof record['provider'] === 'string' && record['provider'].trim() ? { provider: record['provider'].trim() } : {}),
    strongConsistency: record['strongConsistency'],
    atomicLeases: record['atomicLeases'],
    tagInvalidation: record['tagInvalidation']
  });
}

function effectiveCache(cache: RouteCachePolicy | undefined, generation: 'dynamic' | 'static' | 'incremental'): Pick<RouteCachePolicy, 'strategy'> {
  if (cache) return cache;
  return { strategy: generation === 'dynamic' ? 'none' : generation === 'static' ? 'immutable' : 'ttl' };
}
function defaultBackgroundTasks(name: string, runtime: AdapterCapabilities['runtime']): ResolvedAdapterCapabilities['backgroundTasks'] {
  if (name === 'cloudflare-workers' || name === 'cloudflare-pages' || name === 'edge' || name === 'netlify') return 'wait-until';
  if (runtime === 'node' && (name === 'node' || name === 'docker')) return 'process';
  if (runtime === 'bun' || runtime === 'deno') return 'process';
  return 'none';
}
function isEphemeralRuntime(name: string): boolean { return ['vercel', 'netlify', 'aws-lambda', 'serverless', 'cloudflare-workers', 'cloudflare-pages', 'edge'].includes(name); }
function formatRoutes(routes: readonly string[]): string { const preview = routes.slice(0, 4).join(', '); return routes.length > 4 ? `routes ${preview} (+${routes.length - 4} more)` : `routes ${preview}`; }
function error(code: string, message: string): AdapterCapabilityDiagnostic { return Object.freeze({ code, severity: 'error', message }); }
function warning(code: string, message: string): AdapterCapabilityDiagnostic { return Object.freeze({ code, severity: 'warning', message }); }
