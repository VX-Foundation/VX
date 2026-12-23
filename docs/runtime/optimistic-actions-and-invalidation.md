# Optimistic actions, rollback, and invalidation

Every action attempt owns a transaction.

`context.optimistic(resource, updater)` applies `QueryResource.update()` immediately and stores the rollback. If the attempt fails or is superseded, rollbacks run in reverse order.

On success the transaction commits. Invalidations, tag invalidations, and explicit refreshes are queued to a microtask so the mutation result can complete before cache follow-up work begins.

`context.commit(operation)` performs a reactive `batch()` only if the action generation is still current and not aborted. This prevents stale async work from committing state after cancellation/replacement.

`reportProgress({ loaded, total?, message? })` validates non-negative finite progress and requires `total >= loaded` when total is present.
