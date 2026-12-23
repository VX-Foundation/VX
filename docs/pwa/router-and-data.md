# Router and data orchestration

The PWA cache is one participant in VX's mutation and invalidation fabric. Forms, Server Actions, Render Fabric, client query state and Service Worker document metadata share one mutation identity and one resolved invalidation result; they are not independent replay systems.

This chapter is the PWA-facing view of the canonical Router contract in `docs/router/mutation-cache-orchestration.md`.

VX coordinates successful mutations across Forms, Server Actions, the request runtime, Render Fabric, the browser QueryClient, and the framework-owned PWA document cache. These layers share one invalidation result; they are not independent retry systems.

The intended flow is:

```text
Form / Server Action
  -> one mutation identity
  -> application side effect
  -> request-runtime invalidation
  -> Render Fabric dependency resolution
  -> server route/fragment/payload/platform-cache invalidation
  -> mutation receipt committed
  -> response carries resolved invalidation
  -> browser QueryClient invalidation
  -> vx:render-fabric:invalidate
  -> PWA Cache Coordinator
  -> tagged cached documents marked stale
  -> redirect/navigation
```

## Mutation identity

Enhanced Server Actions send `x-vx-mutation-id`. Native and enhanced Forms also carry a hidden `_vx_mutation` field, and enhanced transport mirrors that value in `x-vx-mutation-id`.

A mutation identity is bound to the application/scope, operation, kind (`action` or `form`), and a SHA-256 fingerprint of the validated semantic payload. Reusing the identity with a different semantic payload fails with `VX_MUTATION_ID_CONFLICT`. A concurrent duplicate may wait for the original receipt or fail with `VX_MUTATION_IN_PROGRESS`.

For multipart Forms, the fingerprint is derived from validated semantic values. File values use metadata plus a SHA-256 content digest. VX does not fingerprint raw multipart bytes because browser-generated multipart boundaries may change across a legitimate retry.

The same identity survives Runtime/Data offline retry. Compiler-generated action transport maps `ActionExecutionContext.idempotencyKey` to the RPC mutation identity, so reconnect/background processing does not create a second server-side intent.

## Mutation ledger

Router server applications create a process-local `MutationLedger` by default. The memory ledger protects concurrent/retried execution within one application process and retains committed responses for bounded replay.

Distributed or restart-safe deployments that require cross-instance replay protection must provide a durable atomic `MutationLedger` through `createServerApplication({ mutationLedger })`. The application should scope it to the same authority that owns its mutation data.

A ledger is an idempotency receipt, not a distributed transaction manager. VX cannot make an arbitrary business side effect and a separate ledger commit atomically durable. For financial, inventory, entitlement, or other critical mutations, the application database should enforce the same mutation identity in the transaction that performs the side effect. A handler that performs a side effect and then throws before returning cannot be made exactly-once by an HTTP framework alone.

If an action/form handler has already returned success but response validation/finalization subsequently fails, VX keeps the acquired mutation identity closed and stores a `VX_MUTATION_RESULT_UNAVAILABLE` receipt when possible. Retrying that same identity then replays the failure receipt instead of rerunning the handler. The application must reconcile authoritative state before creating a new intent.

## Render Fabric invalidation

A successful mutation may invalidate tags and/or query names. The Router calls `RenderInvalidationCoordinator.invalidateRuntimeResolved()` before the mutation response is committed. Query invalidations are expanded through the compiler-produced Render Dependency Graph, and the resolved tag set is returned in the mutation result.

This means a mutation such as:

```ts
invalidateServerTags(['products'])
```

or a query invalidation whose dependent fragment carries the `products` tag can invalidate the same logical dependency across route cache, fragment cache, navigation-payload cache, a configured platform cache bridge, browser query state, and eligible PWA document cache entries.

Server invalidation failure is isolated from business mutation retry: once the business handler has succeeded, VX does not rerun it merely because a cache purge/invalidation observer failed. The next read may miss an optimization, but it must not duplicate the mutation.

## Public response tag propagation

For a public route that is eligible for framework-owned document caching, the Router can emit:

```text
X-VX-PWA-Cache: public
X-VX-Render-Tags: products,catalog
```

The tag header is bounded to 64 normalized tags, 128 characters per tag, and 4096 encoded characters total. Invalid/control-character or over-budget tag sets do not receive the public PWA-cache opt-in.

P10 security rules remain authoritative. A response is not opted into this coordination when it is private, declares `no-store`/`no-cache`, emits `Set-Cookie` when observable, or otherwise violates PWA storage governance.

## PWA Cache Coordinator

`@vx-foundation/pwa/cache-coordinator` exposes the browser-side coordination protocol. Router runtime normally emits it automatically after QueryClient invalidation. Applications can also emit a manual cache invalidation:

```ts
import { invalidatePWACache } from '@vx-foundation/pwa/cache-coordinator'

invalidatePWACache({
  tags: ['products'],
  source: 'manual'
})
```

The production Service Worker receives only a bounded `vx.render-invalidation` envelope. It does not receive business mutation arguments. It scans only the current scope's VX offline-document metadata and marks matching entries stale. A subsequent online network-first navigation refreshes the document; if the network is unavailable, a matching stale cached document may still be served and reported as `stale`.

A mutation id is stored with the stale marker when present. Re-delivery of the same invalidation envelope is therefore idempotent for the PWA metadata operation.

The Service Worker continues to declare `mutationReplay: not-supported`. It never executes Forms, RPC, or application Server Actions.

## Redirect, revalidation, offline, and background replay

VX uses the following ownership rules to prevent independent replay loops:

- **Native Form redirect:** the server invalidates Render Fabric and commits the mutation receipt before returning HTTP `303`. The following GET does not execute the mutation again.
- **Enhanced Form redirect:** the client awaits QueryClient + cache coordination before Router navigation. Navigation is a read.
- **Revalidation:** cache/query revalidation is read-only and does not reuse mutation transport.
- **Network retry:** the same mutation identity is retained for the same intent; committed results are replayed.
- **Offline queue/background replay:** Runtime/Data owns the business mutation queue and preserves the action `idempotencyKey`. PWA Background capabilities may wake or invoke declared backend work, but the PWA Service Worker does not become a generic mutation queue.
- **PWA invalidation replay:** repeating a `render-invalidation` message only repeats a stale-marker operation and does not call application mutation code.

This gives VX at-most-one handler execution for a committed identity within the configured ledger's authority. Strong exactly-once business semantics across crashes/instances require a durable datastore transaction/idempotency constraint owned by the application.

## Diagnostics and recovery

Mutation protocol failures use explicit errors:

- `VX_MUTATION_ID_CONFLICT`: one identity was reused with different semantic input;
- `VX_MUTATION_IN_PROGRESS`: another execution owns the same identity and no committed receipt became available inside the wait budget;
- `VX_MUTATION_RESULT_UNAVAILABLE`: the handler returned, but VX could not safely finalize its normal response; the identity remains closed to automatic re-execution.

For `VX_MUTATION_RESULT_UNAVAILABLE`, reconcile the application's authoritative state. Do not blindly create a fresh mutation identity and retry a non-idempotent business operation.

## Router runtime hook

`ApplicationRouterConfig.onInvalidation` is the optional browser observer that runs after the Router runtime has applied the invalidation to its QueryClient. The built-in Router also emits the same normalized invalidation through `vx:render-fabric:invalidate`, so applications should use `onInvalidation` for additional observation/integration rather than re-executing the business mutation.
