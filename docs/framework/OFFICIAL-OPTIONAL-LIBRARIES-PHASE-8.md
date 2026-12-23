# Official Optional Libraries — Phase 8 registry-driven compiler source ownership

Phase 8 removes external-framework autodetection from the VX compiler. The compiler no longer owns a table that maps concrete source extensions to concrete framework identities. External source ownership is resolved from the single Official Optional Library selected by the Phase 2 registry and Phase 3 exclusivity policy.

## Fidelity note

This document describes the repository after Phase 8. React, Vue and Svelte already live in their official optional packages, and `packages/interop` is neutral. Phase 8 removes compiler-side framework guessing only. The bundler still contains the legacy `usage.react`, `usage.vue` and `usage.svelte` branches until Phase 9.

## Compiler invariant

`packages/compiler/src` contains no concrete external-framework identity and no concrete external-framework extension catalog. The compiler understands only:

- native `.vx` source, which can never be claimed by an adapter;
- an optional active external source owner;
- that owner's opaque adapter identity;
- the extensions declared by validated Official Optional Library metadata.

The compiler does not infer an integration from a file it happens to encounter.

## Source ownership metadata

An external-framework Official Optional Library can declare source ownership in its existing adapter metadata:

```json
{
  "vx": {
    "optionalLibrary": {
      "kind": "external-framework",
      "adapter": {
        "abiVersion": 1,
        "entrypoint": "./adapter",
        "extensions": [".ext"]
      }
    }
  }
}
```

The registry validates declared extensions as lowercase extension tokens, requires them to be unique when present, and rejects an adapter that attempts to claim `.vx`.

The three official integrations now publish this metadata for their own source contracts. Those concrete values live in the optional packages and package manifests, not in the compiler.

## Metadata-only routing

Compiler source ownership uses `discoverExternalFrameworkApplicationState()` and reads the validated `vx.optionalLibrary.adapter.extensions` value. This step does **not** import or execute the adapter entrypoint.

The routing sequence is:

```text
application dependencies
        ↓
Official Optional Library registry
        ↓
Phase 3 zero-or-one external-framework state
        ↓
adapter.extensions metadata
        ↓
compiler source ownership
```

Compilation, SSR, hydration, HMR and source-map hooks remain separate capability executions through the adapter ABI.

## Pure VX

When no external-framework Official Optional Library is enabled, the source-owner state is empty. Native `.vx` modules continue to compile normally. A component import that targets a non-VX source cannot silently activate another toolchain.

It fails closed with `VX_EXTERNAL_FRAMEWORK_NOT_ENABLED`.

The compiler never installs a package, scans the project looking for a likely framework, or changes application state because a source file exists.

## Enabled adapter

When exactly one external framework integration is enabled, the compiler accepts an external component source only if the active integration metadata declares ownership of that extension.

The resulting `ExternalComponentDescriptor.framework` carries the opaque adapter identity, for example an Official Optional Library package identity. The compiler does not shorten, translate or interpret that identity.

If a source extension is not owned by the active adapter, compilation fails with `VX_EXTERNAL_FRAMEWORK_NOT_ENABLED`. More detailed cross-integration import guidance remains Phase 12 work.

## TypeScript virtual program

The TypeScript analysis path previously recognized external imports with its own concrete extension regular expression. That duplicate knowledge is removed in Phase 8.

`virtual-ts` now receives the set of imports already resolved as external by the component graph and models only those bindings as external handles. It does not inspect source suffixes to rediscover the framework.

## Fail-closed registry errors

Invalid Official Optional Library state is surfaced before component graph construction. Examples include:

- multiple external-framework integrations, preserving `VX_EXTERNAL_FRAMEWORK_CONFLICT` from Phase 3;
- invalid optional-library metadata;
- missing source-ownership metadata on an active integration;
- malformed adapter extension metadata.

There is no fallback to the old extension switch.

## Diagnostics

Application-facing diagnostics introduced or used by this phase include:

- `VX_EXTERNAL_FRAMEWORK_NOT_ENABLED`
- `VX_EXTERNAL_ADAPTER_SOURCE_OWNERSHIP_MISSING`
- `VX_EXTERNAL_FRAMEWORK_CONFLICT`
- `VX_EXTERNAL_FRAMEWORK_REGISTRY_INVALID`
- `VX_OPTIONAL_LIBRARY_ADAPTER_EXTENSIONS_INVALID`

Release-governance diagnostics include:

- `VX_COMPILER_EXTERNAL_AUTODETECTION_REMAINS`
- `VX_COMPILER_SOURCE_OWNERSHIP_BROKEN`
- `VX_COMPILER_PHASE_BOUNDARY_BROKEN`
- `VX_COMPILER_RELEASE_CONTRACT_MISSING`
- `VX_COMPILER_PHASE8_TEST_FAILURE`

## Phase 9 boundary

Phase 8 does not remove bundler-specific framework switches. The following legacy state intentionally remains until Phase 9:

```text
usage.react
usage.vue
usage.svelte
```

The bundler temporarily translates the opaque adapter identity produced by the compiler into those legacy branches so current build/HMR behavior remains intact. Phase 9 will replace that translation and plugin selection with registry/adapter capabilities.

## Release gate

Phase 8 ships implementation, tests, canonical documentation, generated `apps/docs`, an example, diagnostics, explicit DevTools applicability and a release gate.

The gate verifies that:

- no concrete framework names or concrete external extension catalog remain in compiler source;
- source ownership comes from validated Official Optional Library metadata;
- ownership discovery does not execute adapter code;
- `.vx` cannot be claimed by an external adapter;
- unowned external sources fail closed;
- the TypeScript virtual program consumes resolved external imports instead of extension inference;
- historical P4–P7 gates remain monotonic after the P8 cleanup;
- Phase 9 bundler selectors still exist until their dedicated removal.

## What Phase 8 intentionally does not do

Phase 8 does not remove bundler autodetection, does not create CLI project choices, does not implement final cross-integration diagnostics, does not create the final External Framework DevTools inspector and does not remove the remaining bundler legacy branches. Those remain in Phases 9, 11, 12 and 14 respectively.
