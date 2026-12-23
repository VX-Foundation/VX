# Managed effects and async work

Compiler-authored `.vx` `effect {}` blocks lower to `managedEffect()` because asynchronous work needs cancellation and stale-result protection.

```ts
const task = managedEffect(async ({ signal, onCleanup, commit }) => {
  const response = await fetch('/api/profile', { signal });
  const profile = await response.json();
  commit(() => currentProfile.value = profile);
  onCleanup(() => console.log('effect replaced'));
});
```

Each new run aborts the previous generation. `commit()` succeeds only while the generation is still current and not aborted. Cleanup callbacks registered after a generation has already been superseded are executed immediately rather than leaked.

`ManagedEffectContext` exposes `signal`, `onCleanup()`, and `commit()`. `ManagedEffect` also exposes the current `signal`.
