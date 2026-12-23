# Development rendering and HMR

The Vite plugin compiles `.vx` files into client/server virtual modules and tracks component contracts for hot updates.

## Virtual entries

Important generated modules include application/browser/server entries and virtual style modules. The browser entry installs the router, query/store runtime, island hydration, and development DevTools bridge.

## HMR compatibility

On a changed component, the plugin recompiles the component project and compares HMR signatures. It emits a `vx:hmr-contract` event describing whether the update is compatible and whether state can be preserved.

If compatibility cannot be proven, the dev server requests a full reload rather than preserving state unsafely.

If compatibility is proven, the browser entry may preserve its `QueryClient` and `StoreRegistry` through Vite hot data; otherwise they are disposed.

## Current Design System limit

Design System changes currently invalidate the broader module graph/full reload path rather than performing dependency-proven selective Visual recompilation. That limit belongs to the Design Systems/Visual HMR contract, not to route hydration semantics.
