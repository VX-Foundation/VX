# Compiler and runtime boundary

The public `.vx` language is the preferred application-facing API. Runtime functions are implementation primitives used by generated modules and advanced integrations.

## Client lowering

Current compiler lowering includes:

```text
state declaration      → state(initial)
derive declaration     → derive(() => expression)
query declaration      → createQuery(QueryClient, descriptor)
client action          → createAction(handler, { queryClient })
server action proxy    → createServerAction() wrapped by createAction()
effect declaration     → managedEffect()
store declaration      → acquireStore()
dynamic Visual value   → effect(() => setVisualProperty(...))
```

## Server lowering

During SSR:

```text
state                  → request-local `let`
derive                 → computed `const`
query                   → ServerRenderContext.query(...)
store                   → request StoreRegistry lease
server action           → registered separately, cannot execute during SSR render
client action           → inert server placeholder
effect                  → not executed
```

This means browser reactivity is not simulated on the server. SSR computes one deterministic render snapshot for the request.

## Do not code against generated names

Identifiers such as `__vxRuntime`, `__vxCleanup`, `__vxQueryClient`, generated island markers, or generated action ids are compiler implementation details unless a documented public runtime contract explicitly names them.
