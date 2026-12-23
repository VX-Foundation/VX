# VX Render Fabric — Shared Cache and Platform Bridges

VX separates **render-state storage** from **CDN/platform invalidation**.

```text
Render Fabric stores                  Platform cache bridge
--------------------                  ---------------------
route documents      ┐                 purge paths
fragment artifacts   ├─ SharedCache    purge tags
navigation payloads  ┘                 decorate public responses
```

A CDN is not automatically a valid `SharedCacheBackend`. Render Fabric requires deterministic record/index updates, strong consistency for the operations used by the backend, indexed tag invalidation, and atomic regeneration leases.

## Redis

`@vx-foundation/cache/redis` provides `RedisSharedCacheBackend`. It accepts a minimal command executor rather than depending on a Redis client package.

```ts
import { createServerApplication } from '@vx-foundation/server';
import {
  createRenderFabricCacheOptions,
  REDIS_SHARED_CACHE_CAPABILITIES
} from '@vx-foundation/cache';
import {
  RedisSharedCacheBackend,
  redisExecutorFromSendCommand
} from '@vx-foundation/cache/redis';

const backend = new RedisSharedCacheBackend(
  redisExecutorFromSendCommand(redisClient)
);

const application = createServerApplication({
  routes,
  ...createRenderFabricCacheOptions({ backend })
});
```

The Redis implementation keeps records and secondary indexes behind atomic scripts and uses ownership-checked regeneration leases. A Redis Cluster hash tag keeps one Render Fabric cache namespace co-located in a single hash slot.

The build configuration must declare the external backend's actual guarantees:

```ts
adapter: {
  name: 'node',
  options: {
    cacheTopology: 'shared',
    externalSharedCache: REDIS_SHARED_CACHE_CAPABILITIES
  }
}
```

`externalSharedCache: true` is intentionally rejected because it does not prove the semantics required by distributed rendering.

## Transactional KV

`@vx-foundation/cache/kv` provides `TransactionalKeyValueSharedCacheBackend` for KV/storage systems that expose real transactions covering the record and its secondary indexes.

```ts
import {
  TransactionalKeyValueSharedCacheBackend
} from '@vx-foundation/cache/kv';

const backend = new TransactionalKeyValueSharedCacheBackend(providerStore);
```

The provider implementation must serialize conflicting mutations and provide the read/write semantics required by the `TransactionalKeyValueStore` contract. Eventually-consistent KV must not be advertised as a Render Fabric shared backend unless an external coordinator upgrades those guarantees.

## Cloudflare CDN bridge

Storage and CDN purge remain separate. A shared backend can be combined with a platform bridge:

```ts
import { createRenderFabricCacheOptions } from '@vx-foundation/cache';
import { CloudflarePlatformCacheBridge } from '@vx-foundation/cache/platform';

const platformCacheBridge = new CloudflarePlatformCacheBridge({
  zoneId: process.env.CLOUDFLARE_ZONE_ID!,
  apiToken: process.env.CLOUDFLARE_API_TOKEN!,
  origin: 'https://www.example.com'
});

const application = createServerApplication({
  routes,
  ...createRenderFabricCacheOptions({ backend, platformCacheBridge })
});
```

Public cacheable responses are decorated with Render Fabric cache tags. Invalidation can purge tags and same-origin paths. The bridge deliberately rejects purge URLs outside the configured public origin.

## Provider-neutral purge webhook

Private infrastructure can use `WebhookPlatformCacheBridge`. The receiving service maps this versioned envelope onto the provider API:

```json
{
  "version": 1,
  "operation": "invalidate",
  "paths": ["/products/camera"],
  "tags": ["product:camera"],
  "reason": "data"
}
```

The webhook declares which operations it actually supports; VX does not assume `clearAll`, tag purge, or path purge.

## Failure model

Platform purge is part of invalidation correctness. Bridge failures are surfaced to the caller instead of being silently swallowed. The local/shared Render Fabric stores remain authoritative for rendering, while the platform bridge is responsible only for external cache propagation.

For SWR and blocking regeneration under a shared topology, the backing store must provide atomic leases. A deployment adapter must also provide a valid post-response execution mechanism when SWR requires work to continue after the response.
