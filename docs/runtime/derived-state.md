# Derived state

`derive()` creates lazy read-only state.

```ts
const price = state(10);
const quantity = state(2);
const total = derive(() => price.value * quantity.value);
```

The compute function is not rerun immediately for every source write. The derived node becomes dirty and recomputes when its value is next read.

Assignments are rejected:

```ts
// throws
// total.value = 100;
```

Circular evaluation is detected and throws `VX detected a circular derived-state dependency.`.

In `.vx`:

```vx
#script
  derive total: Float = price * quantity
#end script
```

During SSR the compiler evaluates the expression once as a normal request-local value. Browser laziness/dependency tracking applies to the generated client module.
