# Batch, untrack, and reactive errors

## `batch()`

`batch()` does not defer state assignment. It defers scheduling reactive subscribers until the outermost batch exits.

```ts
batch(() => {
  first.value = 1;
  second.value = 2;
});
```

Nested batches are supported.

## `untrack()`

Use `untrack()` when a value is needed without creating a dependency edge.

```ts
const snapshot = untrack(() => counter.value);
```

## Reactive error channel

```ts
const release = onReactiveError((error, label) => {
  report(error, label);
});
```

Local effect handlers take precedence over the global reactive error handlers. Remove global handlers with the cleanup returned by `onReactiveError()`.
