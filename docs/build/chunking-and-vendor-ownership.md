# Chunking and stable vendor ownership

VX supplies a stable `manualChunks` function for the browser graph.

Current ownership rules are:

```text
@vx-foundation/runtime → vx-runtime
@vx-foundation/router  → vx-router
node_modules/pkg       → vendor-pkg
node_modules/@scope/x  → vendor-@scope-x
```

Project modules not matched by those rules are left to Rollup's graph/code-splitting decisions.

## Why stable ownership matters

A package moving between unrelated ad-hoc vendor chunks can invalidate caches even when its bytes did not change. Stable package-derived chunk names make the ownership intent more predictable, while the content hash still determines the final immutable filename.

## Current boundary

This is not a sophisticated graph clustering optimizer. VX does not currently calculate semantic route affinity or automatically merge vendors based on real-user navigation probabilities. `experimentalMinChunkSize` is also delegated to Rollup rather than implemented as a VX graph algorithm.
