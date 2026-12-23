# CORS

CORS is opt-in through `ServerPlatformOptions.cors`.

```ts
cors: {
  origins: ['https://app.example.com'],
  methods: ['GET', 'POST'],
  headers: ['content-type', 'x-vx-csrf'],
  credentials: true,
  maxAgeSeconds: 600
}
```

`origins` may be an allowlist or predicate. Wildcard origin is emitted only when the allowlist contains `*` and credentials are not enabled. Otherwise VX echoes the approved sanitized origin and adds `Vary: Origin`.

When CORS is configured, the platform returns `204` for `OPTIONS` after CORS processing. Denied origins receive `403`.

CORS is a browser policy and is not an authentication or authorization mechanism.
