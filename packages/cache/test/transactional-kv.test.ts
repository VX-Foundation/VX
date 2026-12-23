import { describe, expect, it } from 'vitest';
import { createSharedRenderCacheStores } from '@vx-foundation/router/server';
import { createRenderFabricCacheOptions } from '../src/integration.js';
import { MemoryTransactionalKeyValueStore, TransactionalKeyValueSharedCacheBackend } from '../src/transactional-kv.js';

describe('TransactionalKeyValueSharedCacheBackend', () => {
  it('keeps records and secondary indexes transactionally consistent', async () => {
    const backend = new TransactionalKeyValueSharedCacheBackend(new MemoryTransactionalKeyValueStore());
    const stores = createSharedRenderCacheStores(backend);
    await stores.route.set('route-key', {
      key: 'route-key', pathname: '/products/camera', routeId: 'product', body: '<p>camera</p>', status: 200,
      headers: [], createdAt: Date.now(), tags: ['product:camera'], version: 1
    });
    expect((await stores.route.get('route-key'))?.body).toBe('<p>camera</p>');
    expect(await stores.route.invalidateTags(['product:camera'])).toBe(1);
    expect(await stores.route.get('route-key')).toBeUndefined();
  });

  it('wires one backend into route, fragment, and navigation payload stores', () => {
    const backend = new TransactionalKeyValueSharedCacheBackend(new MemoryTransactionalKeyValueStore());
    const options = createRenderFabricCacheOptions({ backend });
    expect(options.cacheStore).toBeTruthy();
    expect(options.fragmentCacheStore).toBeTruthy();
    expect(options.navigationPayloadCacheStore).toBeTruthy();
    expect(options.platformCacheBridge).toBeUndefined();
  });

  it('serializes lease acquisition across concurrent instances', async () => {
    const backend = new TransactionalKeyValueSharedCacheBackend(new MemoryTransactionalKeyValueStore());
    const [left, right] = await Promise.all([
      backend.tryAcquireLease('route', 'same-key', 'left', 5_000),
      backend.tryAcquireLease('route', 'same-key', 'right', 5_000)
    ]);
    expect([left, right].filter(Boolean)).toHaveLength(1);
  });

  it('rolls a transaction back when the operation fails', async () => {
    const store = new MemoryTransactionalKeyValueStore();
    await expect(store.transaction(async (tx) => {
      await tx.put('a', '1');
      throw new Error('rollback');
    })).rejects.toThrow('rollback');
    expect(await store.transaction((tx) => tx.get('a'))).toBeUndefined();
  });
});
