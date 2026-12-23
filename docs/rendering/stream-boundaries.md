# Deferred and streamed boundaries

Streaming is boundary-driven. A route policy alone does not create useful chunks; server rendering must register deferred HTML through the `ServerRenderContext`.

## Collection deferral

`renderCollection()` can defer a pending server query resource when:

```text
resource.pending === true
and
context.streaming === 'stream'
```

The initial shell contains a structural stream range and a fallback. The eventual collection HTML is registered through `context.defer()`.

## Fragment cache delivery

Compiler-owned fragment caches can declare `delivery: stream`. On a cache miss/expired fragment while the parent route is streaming, the runtime can return a stream placeholder immediately and render that fragment in an isolated request-runtime fork. Fresh/stale cache hits stay inline.

Complete route responses are intentionally not cached while streaming. Fine-grained fragment caching is the supported reuse layer for streamed UI.

## Boundary identifiers

Deferred ids must be unique within a render context. The runtime rejects duplicate streaming boundary ids rather than allowing ambiguous DOM replacement.
