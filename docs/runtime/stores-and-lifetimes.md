# Stores and lifetimes

The runtime `StoreRegistry` provides explicit scoped store lifetimes:

```text
component
tree
route
session
application
request
manual
```

```ts
const userStore = defineStore({
  key: 'user',
  lifetime: 'route',
  create: ({ signal, scopeId }) => ({ signal, scopeId })
});
```

`component` and `tree` entries are automatically disposed when their final lease releases. Route/session/application/request/manual stores remain until `disposeLifetime()` or registry disposal.

The store factory receives `lifetime`, resolved `scopeId`, and an AbortSignal that is aborted when the entry is disposed.

A request-side `.vx` store defaults to `request`; a client-side declaration defaults to `component` when no explicit lifetime is written.
