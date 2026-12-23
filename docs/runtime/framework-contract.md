# Runtime framework contract

This chapter records implementation truth that documentation and code must keep synchronized.

## Sources of truth

- `packages/runtime/src/client.ts`
- `packages/runtime/src/server.ts`
- `packages/runtime/src/state.ts`
- `packages/runtime/src/scheduler.ts`
- `packages/runtime/src/ownership.ts`
- `packages/runtime/src/managed-effect.ts`
- `packages/runtime/src/query/*`
- `packages/runtime/src/action/*`
- `packages/runtime/src/store/*`
- `packages/runtime/src/component.ts`
- `packages/runtime/src/dom.ts`
- `packages/runtime/src/structural.ts`
- `packages/runtime/src/hydration.ts`
- `packages/runtime/src/islands.ts`
- `packages/runtime/src/resumable.ts`
- `packages/runtime/src/request-runtime.ts`
- `packages/runtime/src/server-platform/*`
- `packages/runtime/src/devtools.ts`
- `packages/compiler/src/codegen/dom-setup.ts`
- `packages/compiler/src/codegen/server.ts`
- `packages/compiler/src/data/policy.ts`

## Truth that must remain explicit

- effects run synchronously once, then scheduler-owned on later invalidations;
- scheduler priorities are `immediate`, `user-blocking`, `normal`, `transition`, `idle`;
- scheduler cooperative slice is 8 ms and one-flush guard is 100,000 tasks;
- query default retention is five minutes and default retries are two;
- action default concurrency is cancel-previous and default retries are zero;
- query `persist` is not durable storage;
- offline action queuing requires an ActionQueue;
- component/tree stores auto-release at zero leases; other lifetimes require explicit scope/registry disposal;
- SSR state/derive values are request-local snapshots and browser effects do not run on the server;
- route hydration policy remains `full`, `islands`, or `none`; resumability is low-level today;
- compiler-generated islands currently default to `load` strategy;
- DevTools is observational and sanitized;
- low-level styling/theme/design-system compatibility helpers are not substitutes for Visual or the Design Systems provider pipeline.

A semantic change to these contracts requires runtime tests and documentation updates in the same release.
