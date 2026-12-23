# Render Fabric cache

Generation and caching are separate policies. `generation` answers when an artifact is materialized; `cache` answers whether a rendered artifact can be reused.

Route cache strategies are `none`, `immutable`, `ttl`, and `swr`. Scopes are `public`, `private`, and `partitioned`. Cache policy can declare freshness, stale windows, stale-if-error, tags, and low-cardinality `vary` dimensions.

`ttl` and `swr` require `freshSeconds`; `swr` also requires `staleSeconds`. Partitioned cache requires at least one `vary` dimension.

The server exposes replaceable route, fragment, and navigation-payload stores, a render dependency graph, tag/path invalidation, shared-cache contracts, platform purge bridges, regeneration leases, diagnostics, and a privacy-safe inspector snapshot.

Streamed full-route responses and routes containing server forms cannot use complete-route caching under the current safety contract.

## Mutation-driven cache coordination

Successful Forms and Server Actions can propagate one resolved invalidation through Render Fabric, QueryClient, and the PWA document cache. `RenderInvalidationCoordinator.invalidateRuntimeResolved()` expands query dependencies to their dependent Render Fabric tags before the result is returned to the browser. Public Router responses expose only bounded tags to PWA storage; P10 private-response rules remain fail-closed. See [Mutation and cache orchestration](./mutation-cache-orchestration.md).
