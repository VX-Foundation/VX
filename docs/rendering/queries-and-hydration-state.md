# Queries and hydration state

Server-rendered queries are dehydrated into the document state so the client can continue from the server result instead of immediately refetching equivalent data.

## Server

A `ServerRenderContext` owns a request-local `QueryClient`. Server query resources record data/status and participate in fragment dependency tracking.

Before the document closes:

```ts
dehydrateQueryClient(context.runtime.queryClient)
```

is serialized into `__VX_STATE__` when hydration is enabled.

## Client

The generated browser entry creates or reuses a `QueryClient` and calls `hydrateQueryClient()` before the application router starts. The client router repeats hydration defensively when it constructs its runtime context.

## Fragment replay

Render Fabric fragment cache artifacts can contain fragment-owned dehydrated query state. When a cached fragment is replayed, its query state is merged back into the active request so the final document remains consistent with the HTML it contains.
