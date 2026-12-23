# Runtime data layer vs @vx-foundation/data

The Runtime owns the universal core:

```text
QueryClient
createQuery
query keys/policies/retry/cancellation
SSR dehydration/hydration
createAction
optimistic transactions
ActionQueue interface
```

`@vx-foundation/data` builds higher-level data platform features on top of it and currently publishes dedicated entry points for persistence, broadcast, offline, infinite, realtime, and hub behavior.

This boundary matters for bundle size and ownership. A project that only needs normal queries/actions does not need the complete extended data package. Conversely, `QueryPolicy.persist` does not secretly install browser persistence; use the data persistence surface when durable storage is required.
