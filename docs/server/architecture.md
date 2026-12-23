# Server architecture

VX separates network hosting, request-platform concerns, Router execution, and server rendering so each deployment boundary has a clear owner.

```text
Node HTTP / adapter Fetch event
          ↓
network adapter
          ↓ Request
ServerPlatform (optional)
  request id
  timeout / abort
  cookies + session
  locals
  rate limit / CORS
  middleware
  logging / tracing
  security headers
          ↓
Router ServerApplication
  endpoint match
  action/form RPC
  middleware/loaders
  SSR/static response
  SEO / robots / sitemap
  Render Fabric
          ↓
Runtime
  request runtime
  render context
  serialization
  CSRF primitives
          ↓
Response / ReadableStream
```

`ServerPlatform` can wrap any `ServerHandler`. `createServerApplication()` is the integration point when the terminal handler is the Router application.

## Fetch-first contract

The main execution boundary is `handle(request: Request): Promise<Response>`. Node-specific hosting is an adapter on top of that model. This keeps Router/server rendering compatible with Fetch-based deployment adapters while keeping Node-only concerns out of the Router core.
