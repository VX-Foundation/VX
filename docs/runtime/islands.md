# Islands runtime

`hydrateIslands()` hydrates compiler-emitted island ranges instead of claiming the whole application tree.

Serialized island strategies recognized by the runtime are:

```text
load
lazy
idle
visible
interaction
```

The runtime can defer module loading/hydration according to those strategies and can snapshot/replay an interaction event for interaction-triggered hydration.

However, the compiler's current declarative island emission does not pass an explicit strategy and therefore uses the default `load` strategy. The additional strategies are runtime capabilities, not yet a general `.vx` component annotation surface.

The default island runtime creates a QueryClient and StoreRegistry and hydrates dehydrated query state when provided.
