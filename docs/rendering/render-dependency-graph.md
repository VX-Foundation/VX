# Render Dependency Graph

The Render Dependency Graph connects structural rendering identities without storing unbounded request cardinality.

Node kinds are:

```text
query
fragment
route
payload
```

An edge means the consumer depends on the dependency. Invalidating a query/tag can therefore reach dependent fragments, route documents, and navigation payloads.

The compiler provides static fragment/query/component relationships through `RenderDependencyManifest`. Runtime rendering adds route-to-fragment bindings after real execution proves that a route used those fragments.

Dynamic cache keys such as individual product ids remain in cache-store indexes rather than becoming permanent graph nodes. This prevents the graph from turning into a history of all requests.
