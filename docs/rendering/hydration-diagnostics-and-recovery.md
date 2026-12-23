# Hydration diagnostics and recovery

The runtime exposes structured hydration diagnostics rather than silently accepting arbitrary server/client drift.

Current diagnostic codes are:

```text
VX_HYDRATION_MISSING_ELEMENT
VX_HYDRATION_TAG_MISMATCH
VX_HYDRATION_NAMESPACE_MISMATCH
VX_HYDRATION_MISSING_COMMENT
VX_HYDRATION_MISSING_TEXT
VX_HYDRATION_TEXT_MISMATCH
VX_HYDRATION_UNCLAIMED_NODE
VX_HYDRATION_EXTERNAL_MUTATION
VX_HYDRATION_BOUNDARY_RECOVERED
```

Each diagnostic can carry source id, expected/actual values, a DOM path, and whether recovery occurred.

## Recovery API

The low-level type is:

```ts
export type HydrationRecoveryMode = 'patch' | 'replace' | 'throw';
```

`throw` is currently special-cased by the registry and converts mismatches into errors. The current registry mismatch path does **not** implement a separate semantic branch for `replace` versus `patch`; both follow non-throw fallback behavior. Do not document `replace` as a distinct guaranteed recovery algorithm until the runtime implements that distinction.

`recoverHydrationRange()` is a separate explicit helper that can replace the contents of a marked boundary while preserving interactive field/focus state.
