# VX Router and Navigation

VX Router is the framework-owned routing subsystem. It scans `src/pages`, builds a typed application graph, merges layouts and route policies, validates dynamic parameters, executes loaders and middleware, renders on the client or server, coordinates static generation and Render Fabric caching, applies SEO metadata, and owns accessible client navigation.

The canonical route page is `page.vx`. Layouts use `layout.vx`. Routing policy is static JSON in `route.json` or a page-specific `*.route.json`. Loaders, middleware, endpoints, loading/error/not-found boundaries, redirects, typed search parameters, preloading, preservation, and route cache policy are all part of the same graph.

## Recommended learning order

1. [Getting started](./getting-started.md)
2. [Filesystem routing](./filesystem-routing.md)
3. [Pages and flat routes](./pages-and-flat-routes.md)
4. [Layouts](./layouts.md)
5. [Route groups](./route-groups.md)
6. [Dynamic segments](./dynamic-segments.md)
7. [Typed parameters](./typed-parameters.md)
8. [Search parameters](./search-parameters.md)
9. [Route configuration](./route-configuration.md)
10. [Rendering policy](./rendering-policy.md)
11. [Generation](./generation.md)
12. [Loaders](./loaders.md)
13. [Middleware](./middleware.md)
14. [Endpoints](./endpoints.md)
15. [Redirects](./redirects.md)
16. [Route boundaries](./boundaries.md)
17. [Metadata and SEO](./metadata-and-seo.md)
18. [Links and navigation](./links-and-navigation.md)
19. [Programmatic navigation](./programmatic-navigation.md)
20. [Preloading](./preloading.md)
21. [State, scroll, and focus preservation](./preservation.md)
22. [Accessibility and view transitions](./accessibility-and-transitions.md)
23. [SSR, static output, and hydration](./ssr-static-and-hydration.md)
24. [Render Fabric cache](./render-fabric-cache.md)
25. [Security](./security.md)
26. [Diagnostics and tooling](./diagnostics-and-tooling.md)
27. [Public API reference](./api-reference.md)
28. [Framework contract](./framework-contract.md)
29. [Troubleshooting](./troubleshooting.md)
30. [Production checklist](./production-checklist.md)
