# Runtime performance, memory, and leak discipline

Fine-grained reactivity minimizes update scope, but application performance still depends on lifecycle correctness and avoiding unnecessary effects/queries.

Use:

- scheduler diagnostics for pending/completed/cancelled/error counts;
- QueryClient subscriptions/DevTools for data churn;
- `enableLeakDetection()` and ownership snapshots during development;
- `measureDevtools()` for low-level integrations;
- deterministic disposal of component scopes, query resources, stores, transitions, DOM listeners, and async effects.

The scheduler's 8 ms cooperative slice is a responsiveness guard, not a guarantee that arbitrary synchronous user code yields. A long synchronous callback still blocks the main thread until it returns.

Leak detection sees resources registered in the Runtime ownership system; it cannot discover every external browser/third-party allocation automatically.
