# Query SSR, dehydration, and hydration

Successful query records can be dehydrated into a versioned payload and later hydrated into a browser QueryClient.

```ts
const state = dehydrateQueryClient(serverClient);
const json = serializeQueryState(state);
hydrateQueryClient(browserClient, state);
```

The payload version is currently `1`. Hydration verifies that every decoded key hashes to the hash stored in the payload.

Supported structured query data includes `undefined`, `bigint`, `Date`, `URL`, `Map`, `Set`, arrays, plain objects, strings, booleans, finite numbers, and null. Circular references, unsafe object keys (`__proto__`, `prototype`, `constructor`), unsupported prototypes, functions/symbols, nesting beyond 100, or more than 100,000 visited nodes are rejected.

`serializeQueryState()` escapes `<`, `>`, and `&` for safe embedding contexts.
