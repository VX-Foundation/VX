# State nodes

Low-level state is created with `state(initialValue)`.

```ts
const count = state(0);
count.value = 1;
count.value += 1;
```

`StateNode<T>` exposes:

- `value` getter/setter;
- `update()`;
- `dispose()`;
- an internal dependency set used by the runtime.

`isStateNode(value)` recognizes nodes created by the current runtime.

## `.vx` syntax

```vx
#script
  state count: Int = 0
#end script
```

The compiler generates a client `StateNode`. On the server the same declaration becomes a request-local mutable value for that render rather than a live signal.

## Disposal

Disposing a state node marks it inactive and clears dependents. A disposed node no longer emits notifications. Compiler-generated component cleanup owns the state node lifecycle where the generated module creates it.
