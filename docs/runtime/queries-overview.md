# Managed queries overview

VX Query runtime provides query identity, cache records, deduplication, retries, cancellation, invalidation, freshness, garbage retention, browser online/focus integration, structural sharing, and SSR dehydration/hydration.

In `.vx`:

```vx
#script
  query profile from fetchProfile {
    id: userId
    policy {
      stale: 30s
      retain: 5m
      retry: 2
      network: online
      tags: ["profile"]
    }
  }
#end script
```

The compiler maps the language policy to the runtime `QueryPolicy`.

`QueryClient` is the cache/coordinator. `createQuery()` creates a reactive `QueryResource` bound to a descriptor/input function.
