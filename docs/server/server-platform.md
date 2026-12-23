# ServerPlatform

`createServerPlatform()` provides cross-cutting production services around a terminal `ServerHandler`.

```ts
const app = createServerPlatform(handler, {
  applicationId: 'console',
  middleware: [],
  createLocals,
  sessions,
  security,
  cors,
  rateLimiter,
  rateLimitKey,
  requestTimeoutMs: 15_000,
  logger,
  onLog,
  onSpan,
  onError,
  trustRequestId: false,
  trustProxy: false,
  maxWaitUntil: 128
});
```

The platform resolves request identity, creates request runtime state, resolves the session, creates locals, applies rate limiting/CORS, executes middleware, finalizes the session, applies security headers, emits `Server-Timing`, and keeps request runtime state alive until a streamed body is finished.

`context()` reads the current AsyncLocalStorage context and therefore only works inside an active platform request.
