# Resumable boundaries

`resumeBoundaries()` reconnects serialized boundary state to existing server DOM without remounting the range.

Each boundary contains `id`, `moduleId`, and serialized `state`. The runtime locates `vx:resume:<id>:start/end` comments, creates a range hydration registry, loads the matching module, and invokes `resumeBoundary(context)`.

This is currently a low-level runtime API. The Router hydration policy remains exactly:

```text
full
islands
none
```

The compiler/browser startup does not automatically turn ordinary `.vx` components into resumable boundaries today. Use the Rendering manual for the current route-level contract.
