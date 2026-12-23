# Client rendering runtime API

Most applications should use compiled `.vx` components and the Router. `@vx-foundation/runtime/client` exposes lower-level primitives used by generated code and advanced integrations.

Rendering-related exports include:

```text
createHydrationRegistry
claimHydrationElement
claimHydrationComment
claimHydrationText
readHydrationState
installStreamingPatches
recoverHydrationRange
observeExternalDOMMutations
hydrateIslands
resumeBoundaries
```

The client runtime also exports DOM/component ownership, transitions, state/effects, QueryClient, stores, Visual operations, forms/RPC support, and style utilities.

## Use with care

These APIs are implementation-level building blocks. Calling them manually does not make arbitrary DOM equivalent to compiler-generated VX output. Correct source markers, component contracts, ownership, cleanup, query state, and route lifecycle still matter.
