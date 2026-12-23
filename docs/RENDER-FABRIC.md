# VX Render Fabric

The Render Fabric is the VX rendering/cache architecture that separates **materialization**, **execution**, **delivery**, **hydration**, and **reuse**. The first implementation slice lives in `@vx-foundation/router` and is intentionally compatible with the 0.x route contract.

## Route cache foundation (Phase 1)

A route may now declare cache independently from generation:

```json
{
  "render": "server",
  "generation": { "mode": "dynamic" },
  "cache": {
    "strategy": "swr",
    "scope": "public",
    "freshSeconds": 30,
    "staleSeconds": 300,
    "staleIfErrorSeconds": 3600,
    "tags": ["catalog"],
    "vary": []
  }
}
```

`generation` answers **when an artifact is materialized**. `cache` answers **whether and how a rendered artifact can be reused**. `normalizeRoutePolicyV2()` exposes that separation to runtime/deployment analysis without breaking existing `route.json` files.

### Legacy compatibility

When `cache` is absent, the runtime derives it from the existing generation contract:

| 0.x generation | Render Fabric compatibility policy |
| --- | --- |
| `dynamic` | `cache.strategy = none` |
| `static` | `cache.strategy = immutable` |
| `incremental` | `cache.strategy = ttl`, using `revalidateSeconds` as `freshSeconds` |

`generation.revalidateSeconds` remains supported during the compatibility window, but new work should express freshness in `cache`.

## Cache strategies

- `none`: never reuse the complete route response.
- `immutable`: reuse until explicit invalidation.
- `ttl`: reuse during `freshSeconds`; regenerate synchronously after expiration.
- `swr`: reuse during `freshSeconds`; then serve stale during `staleSeconds` while regeneration is coordinated by the configured cache lease. With a shared backend, the lease is cross-instance; with the in-memory backend it remains process-local.
- `staleIfErrorSeconds`: for `ttl`/`swr`, allows a previously cached success response to be served when blocking regeneration fails.

The HTTP response exposes `x-vx-cache` (`miss`, `hit`, `stale`, `revalidated`, or `stale-if-error`) and `x-vx-cache-version` for diagnostics.

## Cache stores

`RenderCacheStore` replaces the hard-coded `Map` dependency. `MemoryRenderCacheStore` is the default implementation and maintains indexes by pathname and tag. Deployments may provide a durable/distributed implementation through `createServerApplication({ cacheStore })` without exposing Redis, KV, CDN, or provider-specific types to application code.

Reliable async invalidation uses:

```ts
await application.invalidateCache({ tags: ['catalog'] });
await application.invalidateCache({ path: '/products/camera' });
```

`clearIncrementalCache()` remains as a compatibility method.

## Cache scopes and safety

- Public route cache is bypassed when a server session is resolved.
- Without a custom `resolveCacheKey`, public route cache is also bypassed for requests containing `Authorization` or `Cookie`.
- `private` and `partitioned` scopes require an application/deployment cache-key resolver. The runtime will not invent a privacy partition.
- `partitioned` configuration requires at least one explicit low-cardinality `vary` dimension.
- Routes containing server forms cannot cache the complete route response because SSR may contain browser-bound CSRF state.
- Complete streamed responses are not route-cacheable in Phase 1. Streaming + cache will move to fragment boundaries in the Render Graph.
- Only successful responses are written to route cache.

These restrictions prefer a cache miss over cross-user data leakage or poisoning.

## Render Dependency Graph

`RenderDependencyGraph` introduces the graph needed for unified invalidation. Node kinds are:

- `query`
- `fragment`
- `route`
- `payload`

An edge `consumer -> dependency` means that invalidating the dependency also invalidates the consumer. The graph rejects cycles and can resolve cache keys transitively from tags.

Example target graph:

```text
query:product:camera [tag product:camera]
          ^
          |
fragment:product-details
          ^
          |
route:/products/camera
          ^
          |
payload:/products/camera
```

Phase 1 introduced the graph and application-level invalidation hook. Phase 2 now loads a compiler-produced manifest and binds rendered routes to fragment nodes while keeping request-cardinality cache keys inside the cache stores rather than the graph.

## Background revalidation

SWR and blocking regeneration use the same cache lease contract. `scheduleBackgroundTask` lets adapters map post-response work to platform lifecycle primitives such as wait-until/background execution. With `SharedCacheBackend`, leases, version waiting, and invalidation are coordinated across server instances; the Capability Engine rejects deployments that require shared/atomic semantics without proving them.

## Fragment cache boundaries (Phase 2)

VX components can now declare a server-owned fragment boundary directly in `#script`:

```vx
#script
  prop slug: String

  cache fragment {
    strategy: swr
    scope: public
    delivery: stream
    fresh: 30s
    stale: 5m
    staleIfError: 1h
    tags: ["products"]
  }
#end script
```

This is a VX language construct, not a React-style runtime directive. The compiler lowers it to `ServerRenderContext.renderFragment()` and emits a versioned Render Dependency Manifest.

### Deterministic cache identity

A compiler-generated fragment key contains:

- the stable fragment id;
- a transitive SHA-256 source revision (fragment source plus imported dependency revisions);
- the explicit cache partition (`public`, session-private, or deployment-provided partition);
- only the props declared by that component;
- serializable forwarded attributes that can affect its rendered root.

The route runtime injects objects such as `RouteLocation`, `URL`, and `URLSearchParams` into page props. Those objects are **not** accidentally included in the component cache key unless the component explicitly declares the relevant value as a prop. This keeps compiled page fragments cacheable and prevents hidden request state from becoming an implicit cache partition.

The source revision prevents a durable store from serving an artifact created by an older deployment after the component or one of its imported dependencies changes.

### Cached artifact contents

A fragment entry is not HTML-only. It stores:

- rendered HTML;
- fragment-owned dehydrated query state;
- query tags observed while rendering;
- island metadata;
- resumable-boundary metadata;
- versioned nested-fragment dependencies with child freshness ceilings.

On replay the query state is rehydrated. Hydration/resumable ids are remapped into the current request so multiple instances of the same cached fragment cannot collide with boundaries rendered earlier in the document.

Phase 3 makes streaming a first-class fragment delivery policy. `delivery: stream` affects only cache MISS/EXPIRED work while a route is in streaming mode: fresh/stale cache hits remain inline. A miss returns a structural stream placeholder immediately and renders the fragment in an isolated request-runtime fork; when the artifact completes, query/hydration metadata is merged back into the parent request before the document closes. A cached parent that contains a streamed child is not persisted on that request; once the child is cached, the next parent render can capture it normally.

### Safety rules

The compiler rejects fragment caching when the cache key cannot faithfully describe the rendered output, including:

- content regions supplied by a parent;
- VX forms carrying request-bound CSRF state;
- component context injection/provision;
- stores whose state is hidden from the fragment key.

Nested VX components are supported. The compiler walks statically used descendants and rejects hidden store/context/form state under a cached ancestor. At runtime, every cached child embedded by a parent is recorded as `{ key, fragmentId, version, freshUntil }`. Parent replay validates those dependencies recursively; a missing, replaced, invalidated, or no-longer-fresh child forces the parent to render again instead of masking the child with old HTML. Scope composition is also enforced: for example, a public parent cannot persist HTML that embeds a private child.

Private fragments partition automatically by the resolved session id. Partitioned fragments require `resolveFragmentCachePartition`; if no partition is supplied the runtime bypasses the cache instead of guessing.

### Manifest and graph scaling

The compiler manifest records fragment/query/component relationships. The router adds bounded structural `route -> fragment` edges after real rendering proves the relationship.

Dynamic cache keys for individual slugs, products, tenants, and other request values remain in `RenderCacheStore`/`RenderFragmentCacheStore` indexes. They are deliberately **not** accumulated in `RenderDependencyGraph`, preventing the application graph from becoming an unbounded request-history database.

## Nested Fragment Graph + streaming boundaries (Phase 3)

Phase 3 turns component dependencies into runtime freshness constraints instead of treating nested components as an unsupported cache shape. The compiler manifest records only statically used component dependencies (and conservatively includes imported component candidates when `Dynamic` is present). The router keeps route-to-fragment bindings alive for streamed responses after all deferred fragments complete.

The resulting composition can now behave like:

```text
Product route (stream)
├─ Header                  regular/static SSR
├─ ProductInfo             cached parent
│  └─ Price                cached child
├─ Inventory               cached + delivery: stream
└─ BuyButton               island
```

On the first request an Inventory miss streams without allowing an unfinished parent artifact to be persisted. On later requests the Inventory hit is inline and a parent cache boundary may safely reference its exact child version. Child invalidation/freshness automatically prevents the parent from hiding stale nested output.

## Unified Query Invalidation + Navigation Payload Cache (Phase 4)

Phase 4 closes the first end-to-end Render Fabric invalidation chain:

```text
server action / host invalidation
            |
            v
         query name/tag
            |
            v
         fragment
            |
            v
           route
            |
            v
    navigation payload
```

Server actions may use VX-native `invalidate(name)` and `invalidateTags(tags)` primitives. The request runtime records those mutations while immediately invalidating request-local QueryClient state. After the action succeeds, the host receives a normalized invalidation snapshot and the RPC response carries the same snapshot back to the browser. The generated client proxy applies it to the browser QueryClient, preventing server-rendered output and client data state from drifting apart.

The router owns a `RenderInvalidationCoordinator` that applies a single invalidation event to route, fragment, and navigation-payload stores. Query names are resolved through compiler-manifest query identities, then propagated transitively through the structural dependency graph. Store indexes remain responsible for dynamic request keys, so slugs, IDs, locales, and tenants do not turn the graph into request history.

Navigation payloads are cached independently from HTML documents. When explicitly enabled by the client router, `/_vx/navigation` returns serialized route loader data, dehydrated query state, fragment identities/tags, and serializable middleware outcomes. The payload cache has its own `MISS/HIT/STALE/revalidated/stale-if-error` lifecycle and binds `payload:<route> -> route:<route>` in the dependency graph. This lets a client transition reuse server work without downloading a full document while still participating in the same invalidation semantics.

The payload transport is opt-in in Phase 4. Client-only routes and routes with server forms fall back to the existing navigation path until their semantics can be represented without weakening CSRF/request-state guarantees.


## Phase 5 — Adapter Capability Engine and shared cache leases

Render Fabric now treats deployment semantics as a contract rather than an adapter-name assumption. The bundler emits `vx.capabilities.json` and validates application requirements such as streaming, incremental generation, and post-response SWR work against the selected adapter. Official adapters only claim behavior guaranteed by their generated VX deployment runtime.

Cross-instance cache reuse is provider-neutral. `SharedCacheBackend` owns atomic records, secondary indexes, tag invalidation, version waiting, and regeneration leases. `SharedRenderCacheStore`, `SharedRenderFragmentCacheStore`, and `SharedNavigationPayloadCacheStore` adapt that backend to the three Render Fabric cache layers. A Redis, KV, SQL, or platform integration implements the backend contract rather than leaking provider types into application or router APIs.

Regeneration leases now coordinate blocking misses as well as SWR refreshes. A losing instance waits for a newer version for a bounded interval instead of immediately duplicating rendering. Leases can be renewed and expire automatically. The server also exposes `waitForBackgroundWork()` so wait-until style adapters can keep SWR work alive after returning a response.

Adapter option `cacheTopology` may be `process` or `shared`. Shared topology requires either an adapter-provisioned shared backend or an explicit `externalSharedCache` capability object proving strong consistency, atomic leases, and indexed tag invalidation. A boolean `true` is rejected. VX does not silently pretend an ephemeral process cache is distributed.


## Phase 6 — Provider backends and platform cache bridges

Phase 6 turns the provider-neutral Phase 5 contracts into deployable integrations without coupling the router to vendor SDKs. The new `@vx-foundation/cache` package provides a Redis backend, a strongly transactional KV backend, and platform-cache bridges. `createRenderFabricCacheOptions()` wires one shared backend into route-document, fragment, and navigation-payload stores.

Render-state storage and CDN invalidation remain deliberately separate. `SharedCacheBackend` is authoritative for Render Fabric artifacts and distributed leases; `PlatformCacheBridge` propagates path/tag invalidation to an external CDN and may decorate public responses with provider cache tags. This prevents a CDN from being misclassified as a strongly consistent application cache.

The Redis backend stores records and secondary-index memberships in fixed namespace structures and passes every key touched by Lua explicitly through `KEYS`. All VX Redis keys use a configurable common hash tag so multi-key operations remain in one Redis Cluster slot. Lease epochs let `clear()` immediately invalidate outstanding leases without discovering dynamically named lease keys.

`TransactionalKeyValueSharedCacheBackend` is intentionally restricted to providers that can serialize the record/index mutation as one transaction. Eventually-consistent KV does not satisfy the shared Render Fabric contract merely because it is globally distributed.

`CloudflarePlatformCacheBridge` supports public-response cache tags plus tag and same-origin URL purge. `WebhookPlatformCacheBridge` provides a versioned provider-neutral invalidation envelope for private infrastructure. See `docs/RENDER-FABRIC-CACHE-PROVIDERS.md` for deployment wiring and provider requirements.


## Phase 7 — Render Fabric observability and explainable deployment diagnostics

Phase 7 adds a provider-neutral event stream over the Render Fabric. `ServerApplication` now exposes `renderDiagnosticsSnapshot()`, `renderDiagnosticsSummary()`, and `clearRenderDiagnostics()`. Applications may also pass an `observability.observer` callback and bridge events to OpenTelemetry, an APM, structured logs, test assertions, or development tooling without changing cache behavior.

The event model covers route-document cache, fragment cache, navigation payload cache, regeneration leases, dependency bindings, invalidation, platform/CDN purge, and background revalidation. Cache keys are never retained in clear text; events use a stable 64-bit diagnostic fingerprint when correlation is necessary. The in-memory recorder is bounded (256 events by default, configurable to 0–10,000), while aggregate counters continue to expose HIT/MISS/STALE/revalidation/stale-if-error, lease contention, invalidation, purge, and error totals.

Fragment observability originates in `@vx-foundation/runtime` as a minimal cache lifecycle callback and is mapped by the router into the common Render Fabric event contract. This keeps the runtime reusable and avoids making it depend on router diagnostics. `@vx-foundation/server` also provides `createRenderFabricLogObserver()` to bridge the same event stream into the existing structured server logger.

`vx.capabilities.json` is now explainable rather than pass/fail only. In addition to diagnostics and requirements, the capability report contains one machine-readable decision for each deployment requirement, including whether it was required, whether it is available, where that proof came from (`adapter`, `external-cache`, or runtime configuration), affected routes, and a short rationale. This gives CI, deployment tooling, and future DevTools enough information to explain *why* a deployment is safe or rejected.

## Next implementation slices

1. Development Render Fabric inspector/DevTools transport over the structured diagnostics API.
2. Navigation payload adoption policy for generated applications, prefetch integration, and server-form-safe transitions.
3. Query-instance dependency refinement where input-sensitive invalidation needs narrower cardinality than query-name/tag invalidation.
4. Long-running cache conformance/fault-injection suites for lease expiry, backend latency, partial provider outages, and rolling deployments.

## Development inspection

Render Fabric events and the structural dependency graph can be inspected during `vx dev` through the privacy-safe DevTools transport. See [`RENDER-FABRIC-DEVTOOLS.md`](RENDER-FABRIC-DEVTOOLS.md).

## Forms, Actions, QueryClient and PWA cache coordination

The Render Fabric invalidation coordinator is now part of the mutation commit path. Forms/Server Actions record tag/query invalidation in the request runtime; the Router resolves query dependencies to Render Fabric tags and invalidates server route, fragment, navigation-payload and platform caches before returning a successful mutation result. The browser applies the same result to QueryClient and emits a bounded `vx.render-invalidation` envelope for the PWA Cache Coordinator.

The Service Worker only marks matching public documents stale. It never replays the business mutation. Runtime/Data offline replay preserves the original mutation identity, and the server ledger replays committed receipts instead of executing the same identity again. See `docs/router/mutation-cache-orchestration.md` for failure semantics and the durable-ledger boundary.
