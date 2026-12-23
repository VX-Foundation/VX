# VX Runtime

VX Runtime is the execution engine behind compiled `.vx` components. It provides fine-grained reactivity, scheduling, ownership and cleanup, the component and direct-DOM runtime, managed queries/actions/stores, hydration and islands, request-scoped server execution, serialization, transitions, accessibility helpers, and the bridge used by VX DevTools.

## Use the right surface

```text
.vx language declarations
        ↓ compiler-owned lowering
@vx-foundation/runtime/client
        ↓ browser execution
DOM / QueryClient / stores / hydration

request + generated server module
        ↓
@vx-foundation/runtime/server
        ↓
request runtime / server render / actions / serialization
```

Application authors normally express `state`, `derive`, `query`, `action`, `effect`, `store`, component context, Visual behavior, and server actions in `.vx`. Direct imports from the runtime are intended for framework integration, advanced libraries, generated code, or cases where the declarative language does not expose the needed low-level primitive.

## Runtime boundaries

- `@vx-foundation/runtime` re-exports the client/component/devtools surface.
- `@vx-foundation/runtime/client` is the explicit browser/client entry point.
- `@vx-foundation/runtime/server` is the server/request-scoped entry point.
- `@vx-foundation/runtime/devtools` exposes the event bridge helpers.
- `@vx-foundation/data` extends the runtime query/action foundation with persistence, broadcast synchronization, offline queues, infinite data, realtime clients, and hubs.
- Visual and Design System build-time semantics remain owned by the compiler and their dedicated subsystems even though low-level runtime helpers exist for dynamic behavior.

## Current implementation limits

The manual keeps these limits explicit: query `persist` only marks entries for persistence-aware dehydration and does not install durable storage; offline action queuing requires an `ActionQueue`; the scheduler is cooperative rather than a worker-thread scheduler; resumable boundaries are a low-level runtime API rather than a fourth Router hydration policy; generated islands currently use the default `load` strategy; and server rendering evaluates component state/derives per request without running browser effects.
