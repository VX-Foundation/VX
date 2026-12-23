# Offline actions and action batching

Offline action support is pluggable. Setting `networkMode: 'offline-first'` is not enough by itself; the action also needs an `ActionQueue` implementation.

```ts
interface ActionQueue {
  isOnline(): boolean;
  enqueue(request): Promise<unknown>;
}
```

On an offline/network-classified failure, the current optimistic transaction is committed before the queued request is handed to the queue. Queue execution gets a linked AbortSignal and its own transaction.

`runActionBatch()` executes a list of operations with configurable concurrency and optional `stopOnError`. It always returns dense `values` and `errors` arrays and reports status `success`, `partial`, or `error`.

`@vx-foundation/data` supplies higher-level offline mutation queue infrastructure; the Runtime only defines the action-side queue contract.

With `createWebStoragePersistenceAdapter(localStorage)`, tabs sharing a queue key can enqueue and complete different mutations independently. A fresh queue restores those records and any pending mutations saved in the older array format. Use the adapter's `read(key)` and `remove(key)` to inspect or clear the whole stored queue. Each running queue keeps its own in-memory snapshot. An already-open tab can see another tab's writes after the browser propagates its storage changes.

Before starting an executor, the Web Storage queue checks the stored mutation ID. If another tab has already removed that ID and the removal is visible, local callers receive an `AbortError` and the queue continues with the next item. Simultaneous executors still rely on the action's idempotency key. If the first write fails, the mutation stays in memory and enqueuing the same key again retries the insert.


## Separation from PWA P5

`@vx-foundation/pwa` P5 Offline / Router does **not** provide an `ActionQueue` and does not replay Forms, server actions, RPC, or other mutations. Its Service Worker owns only the explicit same-origin navigation fallback contract. Offline mutation queuing remains a separate Runtime/Data capability because it requires idempotency, authorization, conflict, retry, and audit semantics that a navigation cache cannot safely infer.

## One identity across offline replay and RPC

Compiler-generated server actions now pass the Runtime action `idempotencyKey` as `x-vx-mutation-id`. An offline queue must replay the existing action context rather than inventing a new identity for each attempt. The server-side mutation ledger uses that identity plus a semantic request fingerprint to replay a committed result or reject conflicting reuse.

The built-in process-local ledger protects only one server process. Multi-instance/restart-safe exactly-once requirements need an application-provided durable atomic ledger, and critical business side effects should enforce the same key transactionally in the authoritative datastore. See [Mutation and cache orchestration](../router/mutation-cache-orchestration.md).
