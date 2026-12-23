# Client code generation

Client codegen imports the low-level browser primitives from `@vx-foundation/runtime/client` and emits ESM functions for setup, metadata, templates, component creation, and application mounting as appropriate to the module kind.

Examples of current lowering relationships include:

```text
state declaration   → state(...)
derive declaration  → derive(...)
query                → createQuery(...)
action               → createAction(...)
effect               → managedEffect(...)
store                → acquireStore(...)
```

The view emitter generates direct DOM/runtime operations rather than JSX. It emits structural operations for conditions/collections, component scopes/content/parts/forwarding, events, Visual dynamic properties, and hydration-aware behavior.

Generated identifiers such as `__vx...` are implementation details. Application code should target `.vx` language contracts, not generated symbol names.
