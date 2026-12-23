# Rate limiting

`createMemoryRateLimiter()` implements a fixed-window in-memory limiter.

```ts
const limiter = createMemoryRateLimiter({
  limit: 100,
  windowMs: 60_000,
  maxEntries: 10_000 // 10,000 entries
});
```

The ServerPlatform publishes `RateLimit-Limit`, `RateLimit-Remaining`, and `RateLimit-Reset`; denied requests receive `429` plus `Retry-After` when supplied by the limiter.

The default key helper prefers an authenticated principal ID. Proxy IP headers are ignored unless `trustProxy: true`; a deployment adapter can also supply a trusted `remoteAddress`.

`MemoryRateLimiter` is per process. A distributed deployment needs a shared/custom `RateLimiter` when limits must be global.
