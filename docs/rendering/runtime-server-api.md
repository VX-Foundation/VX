# Server rendering runtime API

`@vx-foundation/runtime/server` exposes the lower-level server rendering primitives used by generated component modules and the Router.

Core rendering exports include:

```text
createServerRenderContext
renderText
renderElement
renderAttribute
renderComment
renderStructuralRange
renderIsland
renderResumableBoundary
renderContent
renderCollection
renderDocument
```

It also exposes safe serialization, request context, server actions, CSRF, QueryClient dehydration, stores, component context ownership, and server fragment-cache types.

## `ServerRenderContext`

The context owns:

- request runtime;
- route id and request URL;
- hydration/streaming mode;
- optional nonce and CSRF state;
- islands/resumable/deferred arrays;
- server queries;
- fragment rendering/cache integration;
- cleanup.

Applications normally receive this behavior through `createServerApplication()` rather than constructing a render context by hand.
