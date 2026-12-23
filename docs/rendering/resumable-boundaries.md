# Resumable boundaries

VX runtime contains an experimental low-level resumable-boundary mechanism that reconnects serialized state to existing server DOM without remounting that range.

Server primitives can call:

```ts
renderResumableBoundary(context, moduleId, state, html)
```

which registers state and emits `vx:resume:<id>:start/end` markers when hydration is enabled.

On the client, `resumeBoundaries()` locates those ranges, resolves a module with matching `__vxResume.id`, creates a range hydration registry, and calls `resumeBoundary()` with the serialized state.

## Current framework boundary

The current compiler does **not** automatically emit resumable route/component modules, and the generated browser entry does **not** call `resumeBoundaries()`. Therefore resumability is a runtime capability for advanced/internal integrations, not a current declarative `route.json` hydration mode. The public route hydration modes remain only `full`, `islands`, and `none`.
