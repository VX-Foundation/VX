# Server API reference

The public `@vx-foundation/server` surface currently exports these major contracts and helpers.

## Application/platform

- `createServerApplication`, `VXServerApplication`, `VXServerApplicationOptions`
- `createServerPlatform`, `ServerPlatformApplication`, `ServerPlatformOptions`
- `runWithServerContext`, `currentServerContext`, `optionalServerContext`
- `ServerRequestContext`, `ServerHandler`, `ServerMiddleware`, `ServerPrincipal`, `ServerSession`

## HTTP

- `json`, `text`, `redirect`, `noContent`, `stream`
- `parseRequestBody`, `BodyLimits`, `ParsedRequestBody`
- `CookieJar`, `serializeCookie`, `CookieOptions`

## Sessions/security

- `createSessionManager`, `MemorySessionStore`, `SessionStore`, `SessionManager`
- `authorizeServerRequest`, `requireAuthorization`, `AuthorizationPolicy`
- `applySecurityHeaders`, `applyCors`, `SecurityHeadersOptions`, `CorsOptions`
- `createMemoryRateLimiter`, `rateLimitKeyFromRequest`, `RateLimiter`

## Endpoints/environment/observability

- `defineEndpoint`, `createRouteEndpointHandler`, endpoint contract types
- `readServerEnvironment`, `env`, environment schema types
- `createLogger`, `createTrace`, `createRenderFabricLogObserver`

## Node subpath

- `startNodeServer`, `createStaticFileHandler`, `toWebRequest`, `writeNodeResponse`

For Router-specific server options and methods, use the Rendering API reference and `@vx-foundation/router/server` documentation.

## Public interface fields

The current field-level contracts include:

- `ServerPrincipal`: `id`, `roles`, `permissions`, `claims`.
- `ServerSession`: `id`, `data`, `principal`, `createdAt`, `expiresAt`, `isNew`, `isDirty`, `isDestroyed`, `set`, `delete`, `regenerate`, `destroy`.
- `ServerRequestContext`: `request`, `url`, `requestId`, `startedAt`, `signal`, `runtime`, `locals`, `session`, `responseHeaders`, `waitUntil`, `logger`, `trace`.
- `ServerLogRecord`: `level`, `message`, `timestamp`, `requestId`, `fields`, `error`.
- `ServerPlatformOptions`: `applicationId`, `middleware`, `createLocals`, `sessions`, `security`, `cors`, `rateLimiter`, `rateLimitKey`, `requestTimeoutMs`, `logger`, `onLog`, `onSpan`, `onError`, `trustRequestId`, `trustProxy`, `maxWaitUntil`.
- `CookieOptions`: `domain`, `path`, `expires`, `maxAge`, `httpOnly`, `secure`, `sameSite`, `partitioned`, `priority`.
- `SessionManagerOptions`: `secret`, `store`, `cookie`, `ttlMs`, `rolling`, `createData`, `now`.
- `BodyLimits`: `maxBytes`, `maxFields`, `maxDepth`.
- `SecurityHeadersOptions`: `contentSecurityPolicy`, `crossOriginOpenerPolicy`, `crossOriginResourcePolicy`, `referrerPolicy`, `permissionsPolicy`, `strictTransportSecurity`.
- `CorsOptions`: `origins`, `methods`, `headers`, `exposeHeaders`, `credentials`, `maxAgeSeconds`.
- `AuthorizationPolicy`: `authenticated`, `roles`, `permissions`, `mode`, `predicate`.
- `MemoryRateLimiterOptions`: `limit`, `windowMs`, `maxEntries`.
- `RateLimitKeyOptions`: `trustProxy`, `remoteAddress`, `fallbackKey`.
- `EndpointContract`: `id`, `methods`, `body`, `output`, `contentTypes`.
- `EndpointRouteContext`: `params`, `runtime`, `locals`, `signal`, `session`, `waitUntil`, `logger`, `trace`.
- `EnvironmentField`: `parse`, `optional`, `default`, `secret`.
- `NodeServerOptions`: `hostname`, `port`, `origin`, `requestBodyLimitBytes`, `gracefulShutdownMs`, `compression`, `onListen`, `onError`.
- `StaticFileHandlerOptions`: `root`, `prefix`, `immutablePrefix`, `indexFiles`, `maxAgeSeconds`, `cacheControl`.

`ServerApplicationOptions` from `@vx-foundation/router/server` includes `routes`, `endpoints`, `applicationId`, `basePath`, `clientEntry`, `clientEntryIntegrity`, `styles`, `styleAssets`, `icons`, `documentLinks`, `resourceHints`, `csrfSecret`, `resolveSessionId`, `createLocals`, `authorizeAction`, `verifyActionCsrf`, `authorizeForm`, `verifyFormCsrf`, `onError`, `maxActionBodyBytes`, `maxFormBodyBytes`, `mutationLedger`, `resolveMutationScope`, `mutationTtlMs`, `mutationWaitMs`, `formFlashStore`, `formFlashTtlMs`, `contentSecurityPolicy`, `seo`, `resolveCacheKey`, `cacheStore`, `dependencyGraph`, `renderManifest`, `fragmentCacheStore`, `navigationPayloadCacheStore`, `resolveFragmentCachePartition`, `platformCacheBridge`, `scheduleBackgroundTask`, `observability`, `devtools`, `cacheLeaseTtlMs`, and `cacheLeaseWaitMs`. `mutationLedger` is an atomic mutation receipt store; it defaults to process-local memory, while distributed deployments should provide a durable implementation and an explicit mutation scope when needed.

`ServerApplication` exposes `handle`, `render`, `clearIncrementalCache`, `invalidateCache`, `renderDependencySnapshot`, `waitForBackgroundWork`, `renderDiagnosticsSnapshot`, `renderDiagnosticsSummary`, `clearRenderDiagnostics`, and `renderInspectorSnapshot`.

## Callable interface members

- `ServerLogger`: `debug`, `info`, `warn`, `error`.
- `ServerSpan`: `name`, `startedAt`, `setAttribute`, `recordException`, `end`.
- `ServerTrace`: `startSpan`.
- `ServerHandler`: callable request handler contract.
- `ServerMiddleware`: callable `(context, next)` middleware contract.
- `ServerPlatformApplication`: `handle`, `context`, `waitForBackgroundWork`.
- `SessionStore`: `get`, `set`, `delete`, optional `touch`.
- `ResolvedSession`: `session`, `commit`.
- `SessionManager`: `resolve`, `destroy`.
- `RateLimitDecision`: `allowed`, `limit`, `remaining`, `resetAt`, `retryAfterSeconds`.
- `RateLimiter`: `consume`.
- `EndpointCodec`: `parse`, optional `serialize`.
- `EndpointInvocation`: `context`, `input`, `params`.
- `RunningNodeServer`: `server`, `hostname`, `port`, `close`.
