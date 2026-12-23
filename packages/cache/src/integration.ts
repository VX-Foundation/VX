import {
  createSharedRenderCacheStores,
  type PlatformCacheBridge,
  type ServerApplicationOptions,
  type SharedCacheBackend
} from '@vx-foundation/router/server';

export interface RenderFabricCacheIntegrationOptions {
  backend: SharedCacheBackend;
  platformCacheBridge?: PlatformCacheBridge;
}

export type RenderFabricCacheApplicationOptions = Pick<
  ServerApplicationOptions,
  'cacheStore' | 'fragmentCacheStore' | 'navigationPayloadCacheStore' | 'platformCacheBridge'
>;

/** Wires one shared backend into all Render Fabric cache layers. */
export function createRenderFabricCacheOptions(options: RenderFabricCacheIntegrationOptions): RenderFabricCacheApplicationOptions {
  const stores = createSharedRenderCacheStores(options.backend);
  return Object.freeze({
    cacheStore: stores.route,
    fragmentCacheStore: stores.fragment,
    navigationPayloadCacheStore: stores.payload,
    ...(options.platformCacheBridge ? { platformCacheBridge: options.platformCacheBridge } : {})
  });
}

export const REDIS_SHARED_CACHE_CAPABILITIES = Object.freeze({
  provider: 'redis',
  strongConsistency: true,
  atomicLeases: true,
  tagInvalidation: true
} as const);

export const TRANSACTIONAL_KV_SHARED_CACHE_CAPABILITIES = Object.freeze({
  provider: 'transactional-kv',
  strongConsistency: true,
  atomicLeases: true,
  tagInvalidation: true
} as const);
