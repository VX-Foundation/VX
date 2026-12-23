# Router architecture

The router has build-time and runtime halves.

```text
src/pages
   ↓
route scanner
   ↓
ApplicationGraph
   ├─ routes
   ├─ endpoints
   └─ diagnostics
   ↓
code generation
   ↓
client runtime / server runtime / static generation
```

The scanner owns conventions and policy validation. `RouteRecord` stores path segments, typed parameters, page/layout modules, loaders, middleware, boundaries, policy, queries, actions, forms, and specificity score. The runtime never guesses the filesystem after build-time code generation.

The client runtime owns history, same-origin anchor interception, cancellation, blockers, loading/error/not-found boundaries, preloading, metadata updates, focus/scroll restoration, state preservation, and optional View Transitions.

The server runtime owns HTTP matching, endpoint dispatch, loaders and middleware, SSR/static-compatible rendering, SEO/robots/sitemap responses, actions/forms, Render Fabric cache, dependency invalidation, navigation payloads, and security headers.
