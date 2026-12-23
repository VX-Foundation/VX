import { describe, expect, it } from 'vitest';
import { renderElement } from '@vx-foundation/runtime/server';
import { parseRoutePath } from '../src/build/segments.js';
import { createRenderCacheEntry } from '../src/runtime/cache.js';
import { createServerApplication } from '../src/runtime/server.js';
import { MemorySharedCacheBackend, createSharedRenderCacheStores } from '../src/runtime/shared-cache.js';
import type { RuntimeServerRouteRecord, VXServerRouteComponentModule } from '../src/types.js';

describe('shared Render Fabric cache backend', () => {
  it('shares indexed records and tag invalidation between independent store instances', async () => {
    const backend = new MemorySharedCacheBackend();
    const first = createSharedRenderCacheStores(backend);
    const second = createSharedRenderCacheStores(backend);
    await first.route.set('catalog', createRenderCacheEntry({
      key: 'catalog', pathname: '/catalog', routeId: 'catalog', body: '<h1>Catalog</h1>', status: 200,
      headers: [['content-type', 'text/html']], createdAt: Date.now(), tags: ['catalog'], version: 1
    }));

    expect((await second.route.get('catalog'))?.body).toContain('Catalog');
    expect(await second.route.invalidateTags(['catalog'])).toBe(1);
    expect(await first.route.get('catalog')).toBeUndefined();
  });

  it('coordinates atomic leases and waits for a newer version', async () => {
    const backend = new MemorySharedCacheBackend();
    const first = createSharedRenderCacheStores(backend);
    const second = createSharedRenderCacheStores(backend);
    const lease = await first.route.tryAcquireLease('page', 2_000);
    expect(lease).toBeDefined();
    expect(await second.route.tryAcquireLease('page', 2_000)).toBeUndefined();

    const waiting = second.route.waitForEntry('page', 0, 1_000);
    await first.route.set('page', createRenderCacheEntry({
      key: 'page', pathname: '/page', routeId: 'page', body: '<p>v1</p>', status: 200,
      headers: [], createdAt: Date.now(), tags: [], version: 1
    }));
    expect((await waiting)?.version).toBe(1);
    expect(await lease?.renew?.(2_000)).toBe(true);
    await lease?.release();
    expect(await second.route.tryAcquireLease('page', 2_000)).toBeDefined();
  });

  it('deduplicates a blocking cache miss across two server instances', async () => {
    const backend = new MemorySharedCacheBackend();
    const storesA = createSharedRenderCacheStores(backend);
    const storesB = createSharedRenderCacheStores(backend);
    let renders = 0;
    const record = route('shared-catalog', ['shared-catalog'], {
      renderComponent: async () => {
        renders += 1;
        await new Promise((resolve) => setTimeout(resolve, 40));
        return renderElement('h1', {}, `Catalog ${renders}`, 'title', 'Title');
      }
    });
    record.policy.cache = { strategy: 'ttl', scope: 'public', freshSeconds: 60, tags: ['catalog'], vary: [] };
    const appA = createServerApplication({
      routes: [record], cacheStore: storesA.route, fragmentCacheStore: storesA.fragment,
      navigationPayloadCacheStore: storesA.payload, cacheLeaseWaitMs: 1_000
    });
    const appB = createServerApplication({
      routes: [record], cacheStore: storesB.route, fragmentCacheStore: storesB.fragment,
      navigationPayloadCacheStore: storesB.payload, cacheLeaseWaitMs: 1_000
    });

    const [responseA, responseB] = await Promise.all([
      appA.render('https://vx.test/shared-catalog'),
      appB.render('https://vx.test/shared-catalog')
    ]);
    const [bodyA, bodyB] = await Promise.all([responseA.text(), responseB.text()]);
    expect(bodyA).toContain('Catalog 1');
    expect(bodyB).toContain('Catalog 1');
    expect(renders).toBe(1);
  });
});

function route(id: string, segments: string[], module: VXServerRouteComponentModule): RuntimeServerRouteRecord {
  const parsed = parseRoutePath(segments);
  return {
    id, ...parsed, pagePath: `/src/pages/${id}.vx`, layoutPaths: [], boundaries: {},
    policy: {
      render: 'server', preload: 'none', hydration: 'full', streaming: 'blocking',
      generation: { mode: 'dynamic', entries: [] }, metadata: {}, preserve: { state: false, scroll: true, focus: true }
    },
    queries: [], actions: [], score: parsed.score, loadPage: async () => module, loadLayouts: []
  };
}
