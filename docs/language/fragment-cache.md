# Component render fragment cache

`cache fragment` declares a component-owned server render cache boundary.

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
    tags: ["catalog", "products"]
  }
#end script
```

The declaration is intrinsically server-owned. `server cache fragment` and `export cache fragment` are rejected as invalid modifiers.

The compiler validates the policy and also validates whether the component's inputs are safe to represent in the current fragment cache key. Components using content regions, context, stores, or request-bound VX forms may be rejected at or beneath a cached boundary because those values are not automatically included in the fragment key.

This declaration belongs to the language/compiler contract; runtime cache storage, SWR, leases, invalidation, and streaming delivery are documented in `/rendering` and `/server`.
