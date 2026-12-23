# Server recipes

## Authenticated platform

```ts
const sessions = createSessionManager({ secret, store });

const app = createServerPlatform(handler, {
  sessions,
  middleware: [requireAuthorization({ authenticated: true })]
});
```

## CORS API

```ts
createServerPlatform(api, {
  cors: {
    origins: ['https://console.example.com'],
    credentials: true
  }
});
```

## Rate limit by principal/IP

```ts
createServerPlatform(handler, {
  rateLimiter: createMemoryRateLimiter({ limit: 60, windowMs: 60_000 }),
  trustProxy: true // only behind a sanitizing proxy
});
```

## Typed endpoint

```ts
const endpoint = defineEndpoint(
  { id: 'health.echo', methods: ['POST'], body: { maxBytes: 4096 } },
  async ({ input }) => ({ input })
);
```

Use shared stores rather than the memory implementations when a recipe is deployed across multiple processes/regions.
