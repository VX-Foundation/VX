# Reactivity overview

VX uses fine-grained dependency tracking rather than rerendering an entire component tree after every state write.

```text
state.value read
      ↓
current reactive subscriber records dependency
      ↓
state.value write
      ↓
derives become dirty immediately
effects are queued by scheduler priority
```

Derived values are lazy: a dependency change marks them dirty and notifies downstream subscribers; the compute callback runs when the derived value is read again.

Effects run once synchronously when created. Later invalidations are scheduled through the priority scheduler. Conditional dependencies are retracked on every effect/derive execution, so dependencies that are no longer read are released.

`Object.is` suppresses state notifications when the assigned value is unchanged.
