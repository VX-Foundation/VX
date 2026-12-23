# Runtime architecture

The compiler and runtime split work intentionally. Static structure and CSS are completed as early as possible; runtime code exists only for behavior that must remain live.

```text
.vx source
   ↓
Language AST / semantic analysis
   ↓
Compiler
   ├─ static HTML/SSR instructions
   ├─ static Visual CSS
   ├─ client setup()
   ├─ server setupServer()
   └─ hydration/island metadata
          ↓
Runtime
   ├─ signals + scheduler
   ├─ ownership/lifecycle
   ├─ QueryClient / actions / stores
   ├─ direct DOM + component scopes
   ├─ hydration / islands
   └─ request-scoped server runtime
```

## Client component setup

Generated client setup creates a cleanup stack, component scope, runtime context, QueryClient, StoreRegistry, owner id, and output dispatcher. Query browser events are reference-counted per QueryClient. Cleanup disposes only resources owned by that component/runtime context.

## Server component setup

Server code uses request-scoped context. Component `state` becomes a request-local value, `derive` is evaluated for the render, queries execute through the server render context, stores use the request runtime registry, and browser effects/lifecycle updates are not executed during SSR.

## Ownership rule

A resource must have one explicit owner. Borrowed parent signals/context values are not disposed by children. Component/query/effect/request resources are disposed when their owner ends.
