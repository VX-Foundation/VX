# VX Rendering

VX rendering is the framework pipeline that turns compiled `.vx` route modules into browser-owned UI, server-rendered HTML, generated static documents, hydrated DOM, streamed boundaries, and reusable Render Fabric artifacts. The rendering model is policy-driven: execution, materialization, delivery, hydration, and cache reuse are separate decisions. The default route policy is `render: client`, `preload: intent`, `hydration: full`, and `streaming: blocking`; server and static routes can override the relevant fields explicitly.

## The five decisions

A route can be understood as five orthogonal questions:

1. **Where is the initial UI executed?** `render: client | server | static`.
2. **When is an artifact materialized?** `generation.mode: dynamic | static | incremental`.
3. **How is a server response delivered?** `streaming: blocking | stream`.
4. **How much server DOM becomes client-owned?** `hydration: full | islands | none`.
5. **Can the rendered result be reused?** route and fragment cache policy.

```text
.vx source
   ↓
Compiler
   ├─ client component module
   ├─ server component module
   ├─ Visual CSS
   └─ Render Dependency Manifest
          ↓
Router policy
   ├─ client execution
   └─ server execution
          ↓
Materialization
   ├─ request
   └─ build
          ↓
Delivery
   ├─ blocking document
   └─ streamed document
          ↓
Hydration
   ├─ full
   ├─ islands
   └─ none
```

## Recommended reading order

1. Architecture and route rendering policies.
2. Client, server, and static rendering.
3. Hydration modes and diagnostics.
4. Streaming and deferred boundaries.
5. Static generation and adapter capabilities.
6. Query/form state, metadata, styles, and document bootstrap.
7. Render Fabric fragments, dependency graph, and navigation payloads.
8. Security, performance, diagnostics, runtime APIs, and production checklist.

## Important current boundaries

- `render: "client"` does not SSR the route page. The server returns the document shell plus the client entry and the browser mounts the route.
- `render: "server"` and `render: "static"` execute server component renderers and can hydrate according to route policy.
- In the current server runtime, a client-rendered route uses effective `full` hydration ownership regardless of the configured route hydration field.
- `hydration: "none"` omits `__VX_STATE__` and the module client entry. A streamed server route can still include the small nonce-protected stream patch bootstrap required to apply deferred HTML.
- The island runtime supports `load`, `lazy`, `idle`, `visible`, and `interaction`; compiler-generated interactive components currently use the default `load` strategy.
- Resumable boundaries exist as low-level runtime APIs but are not currently emitted automatically by route/component compilation or started by the generated browser entry.
- Route-level streamed responses cannot use complete-route cache. Streamable fragment cache boundaries are the supported fine-grained path.
