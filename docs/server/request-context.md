# Request context and locals

Every platform request exposes a `ServerRequestContext`:

```ts
interface ServerRequestContext {
  request: Request;
  url: URL;
  requestId: string;
  startedAt: number;
  signal: AbortSignal;
  runtime: RequestRuntime;
  locals: Record<string, unknown>;
  session?: ServerSession;
  responseHeaders: Headers;
  waitUntil(work: Promise<unknown>): void;
  logger: ServerLogger;
  trace: ServerTrace;
}
```

## Locals

`createLocals(request)` is the application-owned place for request-scoped dependencies such as a tenant descriptor, request-safe service facade, locale, or authorization context.

```ts
createLocals: async (request) => ({
  tenant: await resolveTenant(request)
})
```

Do not put process-global mutable state into `locals`; a new object is created per request.

## Async context

`currentServerContext()` and `optionalServerContext()` are backed by Node `AsyncLocalStorage`. This is one reason the high-level `@vx-foundation/server` platform is Node-oriented.
