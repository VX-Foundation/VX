# Query keys, hashing, and deduplication

Runtime query keys use `[name, input]` and are serialized deterministically by `stableSerialize()`.

Supported key values include scalar values, `bigint`, `undefined`, arrays, `Date`, `URL`, and plain objects. Plain-object keys are sorted before serialization. Non-finite numbers, functions, symbols, circular references, and unsupported prototypes are rejected.

```ts
const key = createQueryKey('profile', { id: 42 });
const hash = hashQueryKey(key);
```

The hash is the stable serialized key, not a cryptographic hash.

When deduplication is enabled, callers observing/fetching the same active record share the in-flight work instead of starting a duplicate source execution.
