# Managed queries

A query represents a compiler-managed read operation with deterministic inputs and an explicit runtime policy.

```vx
#script
  query products from Product.list {
    category: category
    page: page

    policy {
      stale: 30s
      retain: 5m
      retry: 2
      retryDelay: 250ms
      backoff: exponential
      execute: universal
      network: online
      deduplicate: true
      refreshOnFocus: false
      refreshOnReconnect: true
      refreshInterval: 0
      structuralSharing: true
      persist: false
      tags: ["catalog", "products"]
      enabled: category != ""
    }
  }
#end script
```

## Supported policy names

`stale`, `retain`, `retry`, `retryDelay`, `backoff`, `execute`, `network`, `deduplicate`, `refreshOnFocus`, `refreshOnReconnect`, `refreshInterval`, `structuralSharing`, `persist`, `tags`, and `enabled` are the compiler-recognized policy entries.

Durations use `ms`, `s`, `m`, or `h` (or `0`). Query inputs are checked for known non-deterministic expressions such as `Date.now()`, `Math.random()`, `performance.now()`, `crypto.randomUUID()`, `crypto.getRandomValues()`, `Symbol()`, and argument-less `new Date()`.

A declaration marked `server query` cannot request client-only execution. A client query cannot request server-only execution without being moved behind the server query boundary.
