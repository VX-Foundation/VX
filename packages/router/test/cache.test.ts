import { describe, expect, it } from 'vitest';
import {
  MemoryRenderCacheStore,
  createRenderCacheEntry,
  renderCacheState,
  resolveRouteCachePolicy
} from '../src/runtime/cache.js';
import { RenderDependencyGraph } from '../src/runtime/dependency-graph.js';
import { normalizeRoutePolicyV2 } from '../src/policy-v2.js';
import type { RoutePolicy } from '../src/types.js';

const BASE_POLICY: RoutePolicy = {
  render: 'server',
  preload: 'intent',
  hydration: 'islands',
  streaming: 'blocking',
  generation: { mode: 'dynamic', entries: [] },
  metadata: {},
  preserve: { state: false, scroll: true, focus: true }
};

describe('Render Fabric cache foundation', () => {
  it('keeps legacy generation behavior compatible while separating cache policy', () => {
    expect(resolveRouteCachePolicy(BASE_POLICY).strategy).toBe('none');
    expect(resolveRouteCachePolicy({
      ...BASE_POLICY,
      generation: { mode: 'static', entries: [] }
    }).strategy).toBe('immutable');
    expect(resolveRouteCachePolicy({
      ...BASE_POLICY,
      generation: { mode: 'incremental', revalidateSeconds: 30, entries: [] }
    })).toEqual(expect.objectContaining({ strategy: 'ttl', freshSeconds: 30 }));
  });

  it('normalizes the compatibility route contract into orthogonal policy v2 dimensions', () => {
    const policy = normalizeRoutePolicyV2({
      ...BASE_POLICY,
      generation: { mode: 'incremental', revalidateSeconds: 30, entries: [] },
      cache: { strategy: 'swr', scope: 'public', freshSeconds: 10, staleSeconds: 50, tags: ['catalog'], vary: [] }
    });
    expect(policy).toEqual(expect.objectContaining({
      version: 2,
      execution: 'server',
      materialization: 'build',
      delivery: 'blocking'
    }));
    expect(policy.cache).toEqual(expect.objectContaining({ strategy: 'swr', freshSeconds: 10, staleSeconds: 50 }));
  });

  it('indexes memory cache entries by path and tags', () => {
    const store = new MemoryRenderCacheStore();
    store.set('a', entry('a', '/products/a', ['catalog', 'product:a']));
    store.set('b', entry('b', '/products/b', ['catalog', 'product:b']));

    expect(store.invalidateTags(['product:a'])).toBe(1);
    expect(store.get('a')).toBeUndefined();
    expect(store.get('b')).toBeDefined();
    expect(store.invalidatePath('/products/b')).toBe(1);
    expect(store.get('b')).toBeUndefined();
  });

  it('distinguishes fresh, stale, and expired SWR windows', () => {
    const cached = entry('page', '/page', [], 1_000);
    const policy = { strategy: 'swr', scope: 'public', freshSeconds: 10, staleSeconds: 20, tags: [], vary: [] } as const;
    expect(renderCacheState(cached, policy, 5_000)).toBe('fresh');
    expect(renderCacheState(cached, policy, 15_000)).toBe('stale');
    expect(renderCacheState(cached, policy, 31_001)).toBe('expired');
  });

  it('loads compiler render manifests into the dependency graph', () => {
    const graph = RenderDependencyGraph.fromManifest({
      version: 1,
      entryId: 'page',
      fragments: [
        {
          id: 'fragment:ProductInfo', moduleId: 'ProductInfo', filePath: '/ProductInfo.vx', revision: 'test-r1',
          cache: { strategy: 'ttl', scope: 'public', freshTimeMs: 60_000, staleTimeMs: 0, staleIfErrorTimeMs: 0, tags: ['products'] },
          queryDependencies: [{ id: 'query:ProductInfo:product', name: 'product', tags: ['product:camera'] }],
          componentDependencies: [], interactive: false
        }
      ]
    });

    expect(graph.snapshot().map((node) => node.id)).toEqual(['fragment:ProductInfo', 'query:ProductInfo:product']);
    expect(graph.invalidateTags(['product:camera']).nodeIds).toEqual(['fragment:ProductInfo', 'query:ProductInfo:product']);
    expect(graph.invalidateTags(['products']).nodeIds).toEqual(['fragment:ProductInfo']);
  });

  it('propagates invalidation through dependency edges and rejects cycles', () => {
    const graph = new RenderDependencyGraph();
    graph.registerNode({ id: 'query:product:1', kind: 'query', tags: ['product:1'], cacheKeys: [] });
    graph.registerNode({ id: 'fragment:product:1', kind: 'fragment', tags: [], cacheKeys: ['fragment:1'] });
    graph.registerNode({ id: 'route:/products/1', kind: 'route', tags: [], cacheKeys: ['route:1'] });
    graph.addDependency('fragment:product:1', 'query:product:1');
    graph.addDependency('route:/products/1', 'fragment:product:1');

    expect(graph.invalidateTags(['product:1'])).toEqual({
      nodeIds: ['fragment:product:1', 'query:product:1', 'route:/products/1'],
      cacheKeys: ['fragment:1', 'route:1']
    });
    expect(() => graph.addDependency('query:product:1', 'route:/products/1')).toThrow(/cycle/);
  });
});

function entry(key: string, pathname: string, tags: readonly string[], createdAt = Date.now()) {
  return createRenderCacheEntry({
    key,
    pathname,
    body: `<p>${key}</p>`,
    status: 200,
    headers: [['content-type', 'text/html']],
    createdAt,
    tags
  });
}
