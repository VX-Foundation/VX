# Server render runtime

`@vx-foundation/runtime/server` provides the low-level rendering primitives used by generated server modules: `createServerRenderContext`, text/attribute/element/comment rendering, structural ranges, collections, content projection, islands, resumable boundaries, and `renderDocument`.

The Router supplies request runtime, loaders, metadata, styles/assets, typed document links, forms, cache hooks, and cleanup around those primitives. `RenderDocumentOptions.documentLinks` currently accepts manifest links only; this is the constrained bridge used by the optional PWA package to publish `rel="manifest"` in SSR/static output.

A `ServerRenderContext` is request-scoped. It provides query execution and resource tracking and must not be retained in process-global state after the render/request lifecycle.

For route-level policies (`render`, `generation`, `hydration`, `streaming`) use the Rendering manual. Runtime server rendering is the primitive layer, not a second router.
