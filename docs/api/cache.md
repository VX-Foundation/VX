# @vx-foundation/cache

VX Render Fabric distributed cache backends and platform cache bridges.

Current package line: `0.3.0`.

## Public entries

- `.` -> `./dist/index.d.ts`
- `./integration` -> `./dist/integration.d.ts`
- `./kv` -> `./dist/transactional-kv.d.ts`
- `./platform` -> `./dist/platform.d.ts`
- `./redis` -> `./dist/redis.d.ts`

## Exported symbols

- `CloudflarePlatformCacheBridge` - class in `platform.ts`
- `CloudflarePlatformCacheBridgeOptions` - interface in `platform.ts`
- `createRenderFabricCacheOptions` - function in `integration.ts`
- `MemoryTransactionalKeyValueStore` - class in `transactional-kv.ts`
- `REDIS_SHARED_CACHE_CAPABILITIES` - const in `integration.ts`
- `RedisCallClient` - interface in `redis.ts`
- `RedisCommandExecutor` - interface in `redis.ts`
- `redisExecutorFromCall` - function in `redis.ts`
- `redisExecutorFromSendCommand` - function in `redis.ts`
- `RedisSendCommandClient` - interface in `redis.ts`
- `RedisSharedCacheBackend` - class in `redis.ts`
- `RedisSharedCacheBackendOptions` - interface in `redis.ts`
- `RenderFabricCacheApplicationOptions` - type in `integration.ts`
- `RenderFabricCacheIntegrationOptions` - interface in `integration.ts`
- `TRANSACTIONAL_KV_SHARED_CACHE_CAPABILITIES` - const in `integration.ts`
- `TransactionalKeyValueEntry` - interface in `transactional-kv.ts`
- `TransactionalKeyValueSharedCacheBackend` - class in `transactional-kv.ts`
- `TransactionalKeyValueSharedCacheBackendOptions` - interface in `transactional-kv.ts`
- `TransactionalKeyValueStore` - interface in `transactional-kv.ts`
- `TransactionalKeyValueTransaction` - interface in `transactional-kv.ts`
- `WebhookPlatformCacheBridge` - class in `platform.ts`
- `WebhookPlatformCacheBridgeOptions` - interface in `platform.ts`

## Stability

Only entries listed above are public. Imports from `src`, `dist`, or undeclared files are unsupported and rejected by the official-application gate.
