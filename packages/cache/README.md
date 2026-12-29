# @vx-foundation/cache

> **Stability: experimental.** Published for evaluation. Its API can change or be removed in any release. See the [stability policy](https://github.com/VX-Foundation/vx/blob/main/docs/STABILITY.md).

Provider integrations for the VX Render Fabric shared-cache contract.

- `RedisSharedCacheBackend`: atomic records, secondary indexes and regeneration leases through Redis scripts.
- `TransactionalKeyValueSharedCacheBackend`: strongly-consistent transactional KV backend for providers that expose real transactions.
- `CloudflarePlatformCacheBridge`: propagates Render Fabric path/tag invalidation to Cloudflare CDN purge APIs.
- `WebhookPlatformCacheBridge`: provider-neutral purge webhook for private CDN/platform integrations.

The package intentionally does not treat eventually-consistent KV storage as a safe distributed Render Fabric cache. If a KV provider cannot offer strong transactional semantics or an external serialization coordinator, use it only behind a provider-specific implementation that satisfies the `TransactionalKeyValueStore` contract.

## Integration

Use `createRenderFabricCacheOptions({ backend, platformCacheBridge? })` to wire one shared backend into route-document, fragment, and navigation-payload caches without repeating store construction.

`REDIS_SHARED_CACHE_CAPABILITIES` and `TRANSACTIONAL_KV_SHARED_CACHE_CAPABILITIES` can be used as explicit `externalSharedCache` capability declarations in VX adapter configuration. Capability declarations describe guarantees; they do not provision infrastructure.
