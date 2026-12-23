# Request-scoped runtime

`createRequestRuntime()` creates one QueryClient, StoreRegistry, and invalidation collector per request.

```ts
const runtime = createRequestRuntime({
  requestId: 'req-123',
  applicationId: 'shop',
  sessionId: 'session-1',
  routeId: 'product'
});
```

`requestId` is required. The optional ids become store scopes.

`invalidateTags()` and `invalidateQuery()` update request-local QueryClient state immediately and record normalized invalidation information for the host/RPC response.

`dispose()` tears down stores and queries and aggregates teardown errors when both fail.
