# Server Render Fabric

The Router server owns Render Fabric, while `@vx-foundation/server` can supply observability and background lifecycle integration.

`ServerApplicationOptions` includes cache store, dependency graph, compiler render manifest, fragment cache, navigation-payload cache, cache partition resolvers, platform cache bridge, background-task hook, observability, devtools, and lease timing.

The public server application exposes:

```text
clearIncrementalCache
invalidateCache
renderDependencySnapshot
waitForBackgroundWork
renderDiagnosticsSnapshot
renderDiagnosticsSummary
clearRenderDiagnostics
renderInspectorSnapshot
```

The process-local memory stores are defaults, not a guarantee of distributed consistency. Use shared stores/leases/platform purge integration when deploying across multiple instances.

See the Rendering and Router manuals for cache policy, SWR, dependency invalidation, and route-generation semantics.
