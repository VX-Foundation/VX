# Managed actions overview

`createAction()` manages mutation concurrency, cancellation, retry, timeout, progress, optimistic updates, query invalidation, refresh, and optional offline queuing.

In `.vx`:

```vx
#script
  action save(name: String): Void {
    optimistic(profile, { name })
    await persistProfile(name)
    invalidateTags(["profile"])
  }
#end script
```

Generated actions receive a compiler-owned `$action` context and aliases such as `optimistic`, `invalidate`, `invalidateTags`, `refresh`, and `progress`.

Default concurrency is `cancel-previous`. Default retries are `0` for actions (queries have a different default). Every run receives an idempotency key; callers may provide their own deterministic key function in the low-level API.
