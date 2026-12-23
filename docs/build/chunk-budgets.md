# Chunk budgets

`build.chunkPolicy` controls post-build browser JavaScript budgets.

```ts
chunkPolicy: {
  maxInitialBytes: 350_000,
  maxAsyncBytes: 500_000,
  maxChunkBytes: 750_000,
  maxChunkCount: 120,
  minimumSharedBytes: 20_000,
  enforce: false
}
```

All numeric values must be positive safe integers.

## What analysis measures

VX classifies browser JS output into `entry` and `chunk` artifacts. It then checks:

- total browser entry/chunk count against `maxChunkCount`;
- every entry/chunk against `maxChunkBytes`;
- entry artifacts against `maxInitialBytes`;
- non-entry chunk artifacts against `maxAsyncBytes`.

`enforce: false` records violations in `vx.bundle-analysis.json` but does not fail the build. `enforce: true` throws an `AggregateError` when violations exist.

## Important interpretation

`maxInitialBytes` currently measures the emitted **entry file itself**, not the sum of its entire static dependency graph. `maxAsyncBytes` currently applies to every non-entry browser JS chunk classified by the analyzer; the analyzer does not prove that a particular chunk is exclusively async.

`minimumSharedBytes` is forwarded to Rollup's `experimentalMinChunkSize` and is not evaluated by the post-build budget code.
