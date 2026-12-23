import type { RuntimeInvalidation } from '@vx-foundation/runtime/server';
import type { RenderCacheInvalidation, RenderCacheStore } from './cache.js';
import type { RenderDependencyGraph, RenderInvalidationResult } from './dependency-graph.js';
import type { RenderFragmentCacheStore } from './fragment-cache.js';
import type { NavigationPayloadCacheStore } from './navigation-payload.js';
import type { PlatformCacheBridge } from './platform-cache.js';
import type { RenderFabricDiagnostics } from './observability.js';

export interface RenderInvalidationCoordinatorOptions {
  graph: RenderDependencyGraph;
  routeCache: RenderCacheStore;
  fragmentCache: RenderFragmentCacheStore;
  payloadCache: NavigationPayloadCacheStore;
  platformCache?: PlatformCacheBridge;
  diagnostics?: RenderFabricDiagnostics;
}

/**
 * Applies one logical invalidation across every Render Fabric artifact store.
 * The dependency graph stays structural while stores own dynamic cache-key indexes.
 */
export class RenderInvalidationCoordinator {
  readonly #graph: RenderDependencyGraph;
  readonly #routeCache: RenderCacheStore;
  readonly #fragmentCache: RenderFragmentCacheStore;
  readonly #payloadCache: NavigationPayloadCacheStore;
  readonly #platformCache: PlatformCacheBridge | undefined;
  readonly #diagnostics: RenderFabricDiagnostics | undefined;

  constructor(options: RenderInvalidationCoordinatorOptions) {
    this.#graph = options.graph;
    this.#routeCache = options.routeCache;
    this.#fragmentCache = options.fragmentCache;
    this.#payloadCache = options.payloadCache;
    this.#platformCache = options.platformCache;
    this.#diagnostics = options.diagnostics;
  }

  async invalidate(input: RenderCacheInvalidation): Promise<number> {
    return (await this.invalidateResolved(input)).count;
  }

  async invalidateResolved(input: RenderCacheInvalidation): Promise<Readonly<{ count: number; tags: readonly string[] }>> {
    const startedAt = Date.now();
    this.#diagnostics?.emit({ scope: 'invalidation', action: 'start', ...(input.path ? { pathname: new URL(input.path, 'http://vx.local').pathname } : {}), ...(input.tags?.length ? { tags: input.tags } : {}), ...(input.queries?.length ? { queries: input.queries } : {}) });
    let invalidated = 0;
    const graphResults: RenderInvalidationResult[] = [];
    const pathEntries: { readonly path: string; readonly scope: 'page' | 'layout' }[] = [];
    if (input.path) {
      pathEntries.push({ path: new URL(input.path, 'http://vx.local').pathname, scope: input.pathScope ?? 'page' });
    }
    for (const entry of input.paths ?? []) {
      pathEntries.push({ path: new URL(entry.path, 'http://vx.local').pathname, scope: entry.scope ?? 'page' });
    }
    for (const entry of pathEntries) {
      invalidated += await this.#routeCache.invalidatePath(entry.path, entry.scope);
      invalidated += await this.#payloadCache.invalidatePath(entry.path, entry.scope);
    }
    if (input.tags?.length) {
      graphResults.push(this.#graph.invalidateTags(input.tags));
      invalidated += await this.#routeCache.invalidateTags(input.tags);
      invalidated += await this.#fragmentCache.invalidateTags(input.tags);
      invalidated += await this.#payloadCache.invalidateTags(input.tags);
    }
    if (input.queries?.length) graphResults.push(this.#graph.invalidateQueryNames(input.queries));
    const graphInvalidation = await this.#invalidateGraphResults(graphResults);
    invalidated += graphInvalidation.count;
    await this.#invalidatePlatform({
      ...(pathEntries.length > 0 ? { paths: pathEntries.map((entry) => entry.path) } : {}),
      ...((input.tags?.length ?? 0) > 0 || graphInvalidation.tags.length > 0
        ? { tags: [...(input.tags ?? []), ...graphInvalidation.tags] }
        : {}),
      reason: 'render'
    });
    this.#diagnostics?.emit({ scope: 'invalidation', action: 'complete', durationMs: Date.now() - startedAt, count: invalidated, ...(input.path ? { pathname: new URL(input.path, 'http://vx.local').pathname } : {}), ...(input.tags?.length ? { tags: input.tags } : {}), ...(input.queries?.length ? { queries: input.queries } : {}), ...(graphResults.length ? { nodeIds: [...new Set(graphResults.flatMap((result) => result.nodeIds))] } : {}) });
    return Object.freeze({ count: invalidated, tags: Object.freeze([...new Set([...(input.tags ?? []), ...graphInvalidation.tags])].sort()) });
  }

  invalidateRuntime(invalidation: RuntimeInvalidation): Promise<number> {
    return this.invalidate({
      ...(invalidation.paths?.length ? { paths: invalidation.paths } : {}),
      ...(invalidation.tags.length ? { tags: invalidation.tags } : {}),
      ...(invalidation.queries.length ? { queries: invalidation.queries } : {})
    });
  }

  async invalidateRuntimeResolved(invalidation: RuntimeInvalidation): Promise<Readonly<{ count: number; invalidation: RuntimeInvalidation }>> {
    const result = await this.invalidateResolved({
      ...(invalidation.paths?.length ? { paths: invalidation.paths } : {}),
      ...(invalidation.tags.length ? { tags: invalidation.tags } : {}),
      ...(invalidation.queries.length ? { queries: invalidation.queries } : {})
    });
    return Object.freeze({
      count: result.count,
      invalidation: Object.freeze({
        tags: result.tags,
        queries: Object.freeze([...invalidation.queries]),
        ...(invalidation.paths?.length ? { paths: Object.freeze([...invalidation.paths]) } : {})
      })
    });
  }

  async clear(): Promise<void> {
    const startedAt = Date.now();
    this.#diagnostics?.emit({ scope: 'invalidation', action: 'clear', reason: 'all' });
    await Promise.all([
      this.#routeCache.clear(),
      this.#fragmentCache.clear(),
      this.#payloadCache.clear()
    ]);
    if (this.#platformCache?.capabilities.clearAll) {
      await this.#platformCache.clear?.();
      this.#diagnostics?.emit({ scope: 'platform-cache', action: 'purge', reason: 'clear-all' });
    }
    this.#diagnostics?.emit({ scope: 'invalidation', action: 'complete', durationMs: Date.now() - startedAt, reason: 'clear-all' });
  }

  async #invalidateGraphResults(results: readonly RenderInvalidationResult[]): Promise<Readonly<{ count: number; tags: readonly string[] }>> {
    const nodeIds = new Set<string>();
    const cacheKeys = new Set<string>();
    for (const result of results) {
      for (const id of result.nodeIds) nodeIds.add(id);
      for (const key of result.cacheKeys) cacheKeys.add(key);
    }
    let invalidated = 0;
    const tags = new Set<string>();
    for (const id of nodeIds) {
      const node = this.#graph.getNode(id);
      if (!node) continue;
      for (const tag of node.tags) tags.add(tag);
      switch (node.kind) {
        case 'fragment':
          invalidated += await this.#fragmentCache.invalidateFragment(id);
          break;
        case 'route': {
          const routeId = id.slice('route:'.length);
          invalidated += await this.#routeCache.invalidateRoute(routeId);
          invalidated += await this.#payloadCache.invalidateRoute(routeId);
          break;
        }
        case 'payload': {
          const routeId = id.slice('payload:'.length);
          invalidated += await this.#payloadCache.invalidateRoute(routeId);
          break;
        }
        case 'query':
          break;
      }
    }
    for (const key of cacheKeys) {
      if (key.startsWith('vxf:')) {
        if (await this.#fragmentCache.delete(key)) invalidated += 1;
      } else if (key.startsWith('vxp:')) {
        if (await this.#payloadCache.delete(key)) invalidated += 1;
      } else if (await this.#routeCache.delete(key)) invalidated += 1;
    }
    return Object.freeze({ count: invalidated, tags: Object.freeze([...tags].sort()) });
  }

  async #invalidatePlatform(input: Readonly<{ paths?: readonly string[]; tags?: readonly string[]; reason: 'render' }>): Promise<void> {
    const bridge = this.#platformCache;
    if (!bridge) return;
    const paths = bridge.capabilities.pathInvalidation ? clean(input.paths ?? []) : [];
    const tags = bridge.capabilities.tagInvalidation ? clean(input.tags ?? []) : [];
    if (paths.length === 0 && tags.length === 0) return;
    const startedAt = Date.now();
    await bridge.invalidate({
      ...(paths.length ? { paths } : {}),
      ...(tags.length ? { tags } : {}),
      reason: input.reason
    });
    this.#diagnostics?.emit({ scope: 'platform-cache', action: 'purge', durationMs: Date.now() - startedAt, ...(paths.length ? { pathname: paths.length === 1 ? paths[0] : undefined } : {}), ...(tags.length ? { tags } : {}), count: paths.length + tags.length, reason: input.reason });
  }
}

function clean(values: readonly string[]): string[] {
  return [...new Set(values.map((value) => value.trim()).filter(Boolean))].sort();
}
