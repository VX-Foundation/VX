# Offline

Offline navigation is a Router-aware, public-document capability. The Service Worker is not a generic HTTP proxy or a business-mutation replay engine.

## Navigation and Router

P5 adds an explicit offline-navigation contract to `@vx-foundation/pwa`. It does not turn the Service Worker into a generic HTTP proxy. Only same-origin `GET` navigation requests (`request.mode === 'navigate'`) can enter the P5 path.

### Enable P5

Offline navigation is opt-in because VX requires an intentional public fallback route:

```ts
pwa({
  offline: {
    fallback: '/offline'
  }
})
```

`offline.fallback` must be an exact root-relative VX page route. The build validates it against the final Router graph. Dynamic fallbacks, redirects, missing page routes, and routes whose declared cache scope is private/partitioned are rejected.

The fallback must also be inside the Service Worker scope. VX reports `VX_PWA_OFFLINE_FALLBACK_OUTSIDE_SCOPE` before worker registration when this ownership boundary is invalid.

### Navigation strategy

P5 intentionally exposes one navigation strategy:

```ts
pwa({
  offline: {
    fallback: '/offline',
    strategy: 'network-first',
    networkTimeoutMs: 4000
  }
})
```

The order is:

```text
navigation
   ↓
network-first
   ├─ network response available → return it
   └─ network failure/timeout
          ↓
      exact cached public document, when enabled
          ↓ miss
      installed /offline fallback
          ↓ miss
      503 Offline
```

P5 does not replay `POST`, form actions, RPC calls, or any other mutation. `mutationReplay` is explicitly `not-supported` in `client/vx.offline.json`.

### Installed fallback

The worker installs the fallback with credentials omitted:

```text
credentials: omit
cache: reload
redirect: error
Accept: text/html
```

The response must be successful HTML and must not declare `private`, `no-store`, `no-cache`, `must-revalidate`, `proxy-revalidate`, `Vary: *`, an opaque response, or a redirect. The Router graph provides the build-time ownership proof; the worker still validates the runtime response before persistence.

### Router ownership

The PWA build receives the same `ApplicationGraph` used to produce `vx.routes.json`. `client/vx.offline.json` records the exact fallback route id/path and a SHA-256 revision derived from the normalized offline policy plus that route identity.

The PWA package does not introduce a second router. VX Router remains authoritative for route discovery, scope, redirects, rendering policy, layouts, forms, SEO, and normal online navigation.

### Browser observability

The production registration bridge emits:

- `vx:pwa:network-state` when the browser reports `online`/`offline` changes;
- `vx:pwa:navigation-state` when the worker reports `network`, `cached`, or `fallback` navigation handling.

These events are observability primitives for application UX and the later PWA DevTools phase. They do not alter Router state themselves.

### Render Fabric cache coordination

PWA navigation caching can now participate in Render Fabric invalidation without taking ownership of mutations. Eligible public Router responses carry bounded `X-VX-Render-Tags`; the worker stores those tags in the P10-protected offline-document metadata sidecar. A `vx.render-invalidation` message marks matching documents stale inside the current Service Worker scope.

The PWA worker still has `mutationReplay: not-supported`. Runtime/Data owns offline business-mutation replay and preserves the server mutation identity; the Service Worker only performs idempotent cache metadata coordination. `@vx-foundation/pwa/cache-coordinator` exposes manual invalidation/observation when an application needs it outside Router-managed flows.

Manual browser coordination uses the dedicated entrypoint:

```ts
import { invalidatePWACache, onPWACacheCoordination } from '@vx-foundation/pwa/cache-coordinator'

const stop = onPWACacheCoordination((event) => {
  console.log(event.state, event.tags)
})

invalidatePWACache({ tags: ['products'], source: 'manual' })
```

`invalidatePWACache()` emits only the normalized cache-invalidation envelope; it is not a mutation transport. Router-managed mutation flows normally emit the same protocol automatically after browser QueryClient invalidation.

## Security and document cache

P5 keeps fallback caching and visited-document caching separate. The fallback is mandatory for P5; visited-document persistence is optional.

### Optional public document cache

Enable exact-path document reuse explicitly:

```ts
pwa({
  offline: {
    fallback: '/offline',
    documents: {
      maxEntries: 24,
      maxBytes: 12 * 1024 * 1024,
      maxDocumentBytes: 2 * 1024 * 1024,
      maxAgeSeconds: 24 * 60 * 60
    }
  }
})
```

`documents: true` uses the same bounded defaults. `documents: false` (the default) means network failure goes directly to the installed fallback.

### Public-response requirement

A normal navigation carries browser credentials. VX therefore persists a visited document only when the response explicitly authorizes public caching with either:

```http
Cache-Control: public
```

or:

```http
X-VX-PWA-Cache: public
```

Responses marked `private`, `no-store`, `no-cache`, `must-revalidate`, `proxy-revalidate`, `Vary: *`, opaque/redirected, non-200, or non-HTML are rejected. Responses exceeding `maxDocumentBytes` or the total byte budget are also not stored.

P5 never treats a route merely being present in `vx.routes.json` as permission to persist an authenticated response.

### Exact-path keys

Visited documents are stored only for same-origin navigation URLs without a query string or fragment. A URL such as `/account?preview=1` can still use the network, but P5 will not persist it as an offline document.

This reduces accidental key explosion and avoids treating query parameters as a safe cache-partition model.

### Metadata sidecar

As in P4, VX does not mutate application responses to attach bookkeeping headers. The original `Response` is stored intact in the document cache. `storedAt` and byte size live in a separate metadata sidecar cache used for TTL and oldest-store eviction.

### Cache cleanup boundary

P5 does not delete every old PWA cache during `activate`. Multi-tab cleanup is still `deferred-to-update-lifecycle` so a newly activated worker cannot blindly remove data an older controlled tab may still require.

### Mutations and Forms

P5 does **not** queue or replay mutations. VX Forms progressive enhancement, server actions, redirects, CSRF, and invalidation continue to use their existing online request contract. Background mutation replay would require idempotency, authorization, conflict handling, retry policy, and audit semantics and is outside P5.

### Fail-closed diagnostics

P5 rejects unsafe configuration/build states including:

- `VX_PWA_OFFLINE_REQUIRES_SERVICE_WORKER`;
- `VX_PWA_OFFLINE_FALLBACK_OUTSIDE_SCOPE`;
- `VX_PWA_OFFLINE_FALLBACK_ROUTE_NOT_FOUND`;
- `VX_PWA_OFFLINE_FALLBACK_DYNAMIC_ROUTE_DENIED`;
- `VX_PWA_OFFLINE_FALLBACK_PAGE_REQUIRED`;
- `VX_PWA_OFFLINE_FALLBACK_REDIRECT_DENIED`;
- `VX_PWA_OFFLINE_FALLBACK_PRIVATE_ROUTE_DENIED`;
- `VX_PWA_OFFLINE_ARTIFACT_MISSING`.

`client/vx.offline.json` is a framework-owned output. Plugins cannot overwrite it even when granted generic `emit-file`/`write-output` capability.
