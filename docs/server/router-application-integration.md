# Router ServerApplication integration

`createServerApplication()` in `@vx-foundation/server` composes `@vx-foundation/router/server` with optional `ServerPlatformOptions`.

The Router side owns routes/endpoints, base path, client/style/icon assets, CSRF hooks, action/form hooks, SEO, Render Fabric stores, navigation payload cache, devtools, and rendering.

The ServerPlatform side can supply session ID, locals, background scheduling, logging, CORS, rate limiting, general middleware, and platform security headers around that Router application.

When platform sessions are enabled, the integration automatically exposes the current platform session ID to the Router unless `resolveSessionId` was explicitly supplied. The same applies to locals and background scheduling.

This is the preferred composition boundary for a full Node-hosted VX application.
