# Router public API reference

The root `@vx-foundation/router` export contains route scanning/code generation, segment parsing, route policy helpers, matching, parameter/search building, metadata functions, loaders/middleware lifecycle, client router creation, route catalog APIs, cache/diagnostic helper types, and the public route model.

Important root functions include:

```text
buildApplicationGraph
scanRoutes
generateApplicationModules
parseRoutePath
parseSegment
compareRouteSpecificity
readRouteConfig
mergeRoutePolicy
normalizeRoutePolicyV2
matchRoute
matchEndpoint
createRouteMatcher
createRouteLocation
buildRoutePath
buildRouteHref
decodeRouteParameter
encodeRouteParameter
decodeRouteSearch
createRouteCatalog
executeRoutePipeline
executeRouteLoaders
composeMiddleware
applyRouteMetadata
renderRouteMetadata
createApplicationRouter
initRouter
```

The `@vx-foundation/router/server` subpath exports server application creation, static-entry generation, Render Fabric cache stores/contracts, dependency graph, shared cache, platform cache bridge, diagnostics, and inspector types.

Internal `src/*` imports are not compatibility contracts.

The `@vx-foundation/router/server` entrypoint exposes `createServerApplication()` for HTTP/SSR applications and `generateStaticEntries()` for build-time materialization, alongside Render Fabric cache, dependency, shared-cache, platform-cache, diagnostics, and inspector contracts.
