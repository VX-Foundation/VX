# Official Optional Libraries — Phase 15 security and isolation

## Fidelity note

This document describes the repository **after Phase 15**. Phases 0–14 already extracted the three external integrations, removed compiler/bundler autodetection, isolated application dependencies, added explicit project creation, precise import diagnostics, consolidated the SSR/External Island lifecycle, and added neutral DevTools observability. Phase 15 hardens the host boundary. The Phase 16 browser/build compatibility matrix is reserved for the following phase.

## Security invariant

An external-framework Official Optional Library does not receive arbitrary host authority merely because it is installed. The VX host grants only the operation capability being invoked, validates the package metadata and ABI before use, confines exported entrypoints to the installed package root, scans package-owned runtime JavaScript before loading the Vite tooling, and fails closed on privileged access.

The `restricted-v1` profile grants **zero privileged host capabilities**:

```text
filesystem
process
environment
child-process
network
compiler-internals
```

These names describe authority that the external adapter does **not** receive through VX.

## Security metadata

Every `kind: "external-framework"` package now declares:

```json
{
  "adapter": {
    "abiVersion": 1,
    "entrypoint": "./adapter",
    "extensions": [".example"],
    "security": {
      "policyVersion": 1,
      "profile": "restricted-v1",
      "privilegedHostCapabilities": []
    }
  }
}
```

The registry rejects missing/unsupported security metadata and rejects any non-empty privileged capability request with `VX_OPTIONAL_LIBRARY_PRIVILEGED_HOST_ACCESS_DENIED`.

## Least-capability adapter invocation

`createExternalAdapterRequestContext()` may represent the capabilities the host has authorized for a workflow, but `invokeExternalAdapterCapability()` narrows the request seen by a hook to exactly the capability being executed.

For example, a host context authorized for `compile` and `diagnostics` does not expose both to the compile hook:

```text
host grant: [compile, diagnostics]
invoke: compile
hook sees: [compile]
```

The request is copied into a deeply frozen plain-data graph before the hook runs. Cycles, functions, symbols, class instances, prototype-control keys, and excessively deep payloads are rejected.

## Resource budgets

The default security policy is versioned and bounded:

```text
request budget   4 MiB
result budget    8 MiB
hook timeout     10 seconds
maximum depth    64
```

A host may choose stricter values within the allowed policy range. Oversized requests/results fail with `VX_EXTERNAL_ADAPTER_BUDGET_EXCEEDED`; an over-time hook fails with `VX_EXTERNAL_ADAPTER_TIMEOUT`.

The timeout bounds the VX request lifecycle. It is not presented as an operating-system process kill primitive.

## Package-owned runtime scan

Before the bundler imports the active optional library's standardized Vite entrypoint, VX scans the package-owned JavaScript under `dist/`.

The `restricted-v1` scan rejects direct use of:

- Node filesystem modules;
- process/environment primitives;
- `child_process`, workers, VM/dynamic-code primitives and low-level network modules;
- direct `fetch`, `XMLHttpRequest`, or `WebSocket` access in package-owned integration code;
- VX compiler, bundler, core, server, runtime, dev-server, tooling, or plugin internals.

This scan is defense-in-depth for **code owned by the Official Optional Library**. Framework/compiler/Vite dependencies encapsulated by that library remain normal package-manager dependencies and retain their own runtime needs; Phase 15 does not claim an OS sandbox around third-party dependencies.

## Entrypoint confinement

External integrations must export the standardized package-local entrypoints:

```text
./adapter
./client
./server
./vite
```

Every export target must be a safe `./...` target. When the bundler resolves the actual Vite entrypoint, VX canonicalizes the path with `realpath` and verifies that it remains inside the canonical installed package root before importing it.

A traversal, external target, or symlink escape fails with `VX_OPTIONAL_LIBRARY_ENTRYPOINT_ESCAPE` or `VX_EXTERNAL_TOOLCHAIN_CONFINEMENT_VIOLATION`.

## ABI and extension ownership

The existing fail-closed checks remain mandatory and now sit inside the security contract:

- adapter ABI must equal the supported ABI version;
- VX compatibility window must include the active VX release;
- adapter identity must equal the installed official package identity;
- source extensions must be unique, normalized, and may not claim `.vx`;
- standard entrypoints must exist in `package.json#exports`;
- only one external framework may be active.

Security hardening does not weaken any Phase 1–14 rule.

## Framework-internal isolation

The three official integration source trees are release-scanned. They may use their own encapsulated technical dependencies and `@vx-foundation/interop/adapter`, but they may not directly import VX host/compiler internals.

That means the adapter contract remains the boundary instead of turning `@vx-foundation/compiler` or `@vx-foundation/runtime` into an unofficial privileged API.

## DevTools

No new framework-specific DevTools code is required. Security failures use the existing common diagnostic pipeline, so the Phase 14 `External Framework` area can surface `VX_EXTERNAL_*` failures without learning framework internals.

## Phase 16 boundary

Phase 15 proves the **security/isolation contract**. It does not claim the full compatibility matrix across Pure VX and each integration for build, HMR, SSR, SPA, islands, hydration, lazy hydration, Router, Forms, Render Fabric, source maps, production output, and browser E2E.

That matrix remains **Phase 16**.

## Diagnostics

Phase 15 governs, among others:

- `VX_OPTIONAL_LIBRARY_SECURITY_METADATA_INVALID`;
- `VX_OPTIONAL_LIBRARY_PRIVILEGED_HOST_ACCESS_DENIED`;
- `VX_OPTIONAL_LIBRARY_ENTRYPOINT_ESCAPE`;
- `VX_OPTIONAL_LIBRARY_PRIVILEGED_MODULE_DENIED`;
- `VX_OPTIONAL_LIBRARY_COMPILER_INTERNAL_ACCESS_DENIED`;
- `VX_OPTIONAL_LIBRARY_NETWORK_ACCESS_DENIED`;
- `VX_EXTERNAL_ADAPTER_PRIVILEGED_HOST_ACCESS_DENIED`;
- `VX_EXTERNAL_ADAPTER_PAYLOAD_INVALID`;
- `VX_EXTERNAL_ADAPTER_BUDGET_EXCEEDED`;
- `VX_EXTERNAL_ADAPTER_TIMEOUT`;
- `VX_EXTERNAL_TOOLCHAIN_SECURITY_VIOLATION`;
- `VX_EXTERNAL_TOOLCHAIN_CONFINEMENT_VIOLATION`;
- `VX_EXTERNAL_SECURITY_RELEASE_CONTRACT_MISSING`;
- `VX_EXTERNAL_SECURITY_PHASE15_TEST_FAILURE`.

## Release gate

Phase 15 is accepted only when the repository proves that:

1. all three official external-framework packages declare `restricted-v1` security metadata;
2. privileged host capabilities are empty;
3. adapter invocation narrows grants to the single capability being executed;
4. adapter requests/results are hardened and budgeted;
5. hook timeout is enforced fail-closed;
6. package-owned runtime is scanned before tooling import;
7. direct filesystem/process/environment/network and VX-internal access is rejected;
8. standardized external entrypoints are package-local;
9. resolved runtime entrypoints cannot escape the installed package root;
10. ABI, VX-version compatibility and extension ownership checks remain intact;
11. Phase 16 compatibility testing is not claimed early;
12. implementation, tests, `docs/`, `apps/docs`, example metadata, diagnostics, DevTools applicability, and release evidence agree.
