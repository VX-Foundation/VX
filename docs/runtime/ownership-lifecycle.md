# Ownership, cleanup, and leak detection

VX treats cleanup as a first-class runtime contract.

```ts
const owner = createResourceOwner('editor-pane');
runWithOwner(owner, () => {
  onOwnerCleanup(() => socket.close(), 'socket');
});
owner.dispose();
```

Owners can create child owners and own cleanup leases. Disposal runs children and resources in reverse-oriented teardown order and aggregates multiple cleanup errors.

`createCleanupStack()` is the primitive generated components use. Pushing into an already disposed cleanup stack executes the supplied cleanup immediately.

## Leak diagnostics

Development tooling can enable stack capture:

```ts
const disable = enableLeakDetection({ captureStacks: true });
console.log(inspectRuntimeLeaks());
assertNoRuntimeLeaks();
disable();
```

Leak diagnostics are runtime development diagnostics, not a production garbage collector.
