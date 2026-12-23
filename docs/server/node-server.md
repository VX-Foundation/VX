# Node HTTP server

`startNodeServer()` adapts any Fetch-style application to Node `http.createServer()`.

```ts
const running = await startNodeServer(app, {
  hostname: '127.0.0.1',
  port: 4000,
  requestBodyLimitBytes: 16 * 1024 * 1024,
  gracefulShutdownMs: 10_000,
  compression: true
});
```

Defaults are host `127.0.0.1`, port `4000`, request body limit 16 MiB, and graceful shutdown timeout 10 seconds.

`toWebRequest()` streams non-GET/HEAD request bodies into a Web `Request`, links client disconnect to AbortSignal, and enforces both declared and streamed body limits.

`writeNodeResponse()` preserves multiple Set-Cookie values where the runtime Headers implementation exposes `getSetCookie()`.
