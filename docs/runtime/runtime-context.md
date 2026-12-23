# Runtime context

A client `RuntimeContext` coordinates the `QueryClient`, `StoreRegistry`, optional hydration registry, optional hydrated form state, optional Router navigation capability, and normalized query/tag invalidation.

```ts
const runtime = createRuntimeContext({
  queryClient,
  stores,
  hydration,
  formStates,
  navigate: (location) => router.navigate(location)
})

runtime.applyInvalidation({
  queries: ['profile'],
  tags: ['account']
})
```

`RuntimeContext` exposes `queryClient`, `stores`, optional `hydration`, optional `formStates`, optional `navigate`, and `applyInvalidation(invalidation)`. `RuntimeContextInput` accepts the same injectable resources plus optional `navigate`. `OwnedRuntimeContext` adds `dispose()`.

The Router supplies `navigate` to mounted route components so enhanced Forms and other runtime-owned features can perform Router-native navigation rather than forcing a document reload. `applyInvalidation()` invalidates named queries and tags in the browser QueryClient; Forms use this after a successful enhanced server submission when the response carries normalized invalidation metadata.

When `createRuntimeContext()` creates its own QueryClient or StoreRegistry, `runtime.dispose()` owns and disposes them. When callers inject those objects, the context treats them as borrowed and does not dispose them.

## Invalidation integration hook

`RuntimeContextInput.onInvalidation` is the optional integration hook invoked after the Runtime has invalidated its local `QueryClient`. It receives the normalized invalidation plus `RuntimeInvalidationContext`, including the mutation identity/source when available. VX Router uses this hook to relay the same successful mutation invalidation to Render Fabric/PWA cache coordination; application hooks must not replay the business mutation.
