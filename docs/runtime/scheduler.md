# Priority scheduler

The Runtime scheduler is cooperative and single-threaded. It does not create Web Workers or Node worker threads.

Current priorities, highest first:

```text
immediate
user-blocking
normal
transition
idle
```

Tasks may return a continuation callback. The scheduler requeues the continuation at the same priority.

## Host scheduling

- normal/user-blocking/immediate work uses a microtask host flush;
- transition work prefers `requestAnimationFrame` when available;
- idle work prefers `requestIdleCallback` with a 100 ms timeout, falling back to a 16 ms timer;
- cooperative non-immediate flushing uses an 8 ms slice;
- one flush is guarded by a 100,000-task maximum.

## API

`scheduleTask`, `cancelScheduledTask`, `runWithPriority`, `startTransition`, `getCurrentPriority`, `flushSync`, `flushScheduler`, `nextTick`, `onSchedulerError`, `getSchedulerDiagnostics`, and `compareSchedulerPriority` form the low-level scheduling surface.

`flushSync()` drains queued work immediately; use it sparingly because it intentionally bypasses cooperative yielding.
