# Keyframes and motion

Visual can parse keyframe steps inside a local role.

```vx
@pulse {
  keyframes {
    from { opacity: 0.6 }
    50%  { opacity: 1 }
    to   { opacity: 0.6 }
  }
}
```

A step may be `from`, `to`, or an integer percentage such as `50%`. Step declarations use Visual properties and are validated/lowered before the `@keyframes` block is emitted.

## Generated name

The compiler generates a scope-specific keyframe name from the component scope and role name, and stores that name in the resolved role. This avoids cross-component keyframe collisions.

## Current binding limitation

In the current implementation, declaring `keyframes { ... }` emits the scoped `@keyframes` block but does **not automatically write that generated name into an `animationName` property**. The generated keyframe name is currently internal Visual IR state; there is no source-level alias that automatically binds the block to the same role.

Animation properties such as `animation`, `animationName`, `animationDuration`, `animationEasing`, `animationDelay`, `animationFill`, `animationIterations`, `animationDirection`, and `animationPlay` exist in the Visual vocabulary, but authors should not assume an implicit connection to the local `keyframes` block until the framework exposes that binding contract.

## Reduced motion

Use `when motion(reduced)` or other supported motion condition forms to adapt styling to user preference rather than relying only on animation defaults.
