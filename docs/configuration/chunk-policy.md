# Chunk policy and bundle budgets

`build.chunkPolicy` defines bundle-size and count budgets used by build analysis.

```ts
build: {
  chunkPolicy: {
    maxInitialBytes: 350_000,
    maxAsyncBytes: 500_000,
    maxChunkBytes: 750_000,
    maxChunkCount: 120,
    minimumSharedBytes: 20_000,
    enforce: false
  }
}
```

These are the current normalized defaults.

## Fields

- `maxInitialBytes` — positive safe integer.
- `maxAsyncBytes` — positive safe integer.
- `maxChunkBytes` — positive safe integer.
- `maxChunkCount` — positive safe integer.
- `minimumSharedBytes` — positive safe integer used by shared-chunk policy.
- `enforce` — default `false`; controls whether budget violations are build-enforced rather than merely reported.

All numeric budget fields are runtime-validated when supplied. Zero, negative, fractional, non-finite, and unsafe integer values are rejected.
