# Official Optional Libraries — Phase 9 registry-driven bundler pipeline

Phase 9 removes concrete external-framework autodetection and toolchain selection from `@vx-foundation/bundler`. The bundler no longer owns framework-specific usage flags, source-extension tables, package switches or concrete runtime wrapper branches.

## Fidelity note

This document describes the repository after Phase 9. Phase 8 already made compiler source ownership registry-driven. Phase 9 completes the same transition in the bundler. React, Vue and Svelte remain concrete only inside their official optional packages. Dependency-shape enforcement for generated applications is Phase 10 work.

## Bundler invariant

`packages/bundler/src` contains no concrete external-framework identities and no concrete external-framework source-extension catalog. In particular, the old state:

```text
usage.react
usage.vue
usage.svelte
```

is removed.

The bundler consumes only an opaque adapter identity already resolved through the Official Optional Library registry and the Phase 3 zero-or-one framework policy.

## Toolchain selection

The bundler discovers reachable External Islands from the compiler-owned application graph. If no reachable external component exists, it returns an empty external plugin list and does not import an optional-library toolchain.

When exactly one adapter owns reachable External Islands, the bundler verifies that this adapter is the active validated Official Optional Library and loads the standardized Vite entrypoint:

```text
<adapter-id>/vite
  └── createExternalFrameworkVitePlugin()
```

There is no framework-name switch and no fallback package lookup.

## Standard client boundary

External Island virtual wrappers are generated through the same standardized client contract:

```text
<adapter-id>/client
  └── createExternalIsland(Component)
```

The wrapper does not know whether the component implementation uses any particular external framework. Concrete lifecycle behavior remains owned by the optional library.

## Pure VX

Pure VX loads zero external-framework Vite plugins. The mere existence of an external source file cannot activate a pipeline. Only reachable components already accepted by the registry-driven compiler graph can cause the single active adapter toolchain to load.

## Fail-closed behavior

If reachable External Islands exist but the application has no active external-framework library, the bundler fails with `VX_EXTERNAL_FRAMEWORK_NOT_ENABLED`.

If reachable descriptors disagree about adapter identity, or disagree with the Phase 3 active adapter, the bundler fails with `VX_EXTERNAL_FRAMEWORK_CONFLICT`.

If the standardized `/vite` entrypoint is missing or does not export `createExternalFrameworkVitePlugin`, the bundler fails with `VX_EXTERNAL_TOOLCHAIN_INVALID`.

There is no hidden installation, toolchain fallback or framework guessing.

## Optional-library ownership

`@vx-foundation/react`, `@vx-foundation/vue` and `@vx-foundation/svelte` each expose the standard client and Vite factories while retaining their concrete implementation-specific exports for compatibility. Their concrete runtime/compiler/plugin dependencies remain inside the optional package.

The bundler depends only on the neutral `@vx-foundation/interop` state contract, not on any concrete framework package.

## HMR

The VX HMR bridge no longer classifies a changed file by concrete extension. A file is treated as an External Island source only when it is already represented by a reachable external descriptor. The native optional-library Vite plugin then owns its framework-specific HMR behavior.

## Diagnostics

Application-facing diagnostics used by this phase include:

- `VX_EXTERNAL_FRAMEWORK_NOT_ENABLED`
- `VX_EXTERNAL_FRAMEWORK_CONFLICT`
- `VX_EXTERNAL_TOOLCHAIN_INVALID`

Release-governance diagnostics include:

- `VX_BUNDLER_EXTERNAL_AUTODETECTION_REMAINS`
- `VX_BUNDLER_ADAPTER_PIPELINE_BROKEN`
- `VX_BUNDLER_PHASE_BOUNDARY_BROKEN`
- `VX_BUNDLER_RELEASE_CONTRACT_MISSING`
- `VX_BUNDLER_PHASE9_TEST_FAILURE`

## Phase 10 boundary

Phase 9 removes bundler-side framework knowledge, but it does not yet declare the final generated-application dependency policy as complete. Phase 10 will prove that Pure VX application manifests contain no external framework dependencies and that integrated applications expose only the selected `@vx-foundation/*` integration at the application layer.

## Release gate

The Phase 9 gate verifies that:

- `packages/bundler/src` has no concrete external-framework identities or source-extension catalog;
- `usage.react`, `usage.vue` and `usage.svelte` no longer exist;
- plugin loading uses only the opaque active adapter identity;
- Pure VX and graphs without reachable External Islands load no external toolchain;
- the virtual client wrapper imports `createExternalIsland` from `<adapter-id>/client`;
- the Vite loader imports `createExternalFrameworkVitePlugin` from `<adapter-id>/vite`;
- all three official integration packages expose both standardized factories;
- Phase 8 compiler neutrality remains intact;
- the Phase 10 dependency-isolation boundary remains explicit.

## What Phase 9 intentionally does not do

Phase 9 does not implement create-vx choices, final cross-integration import diagnostics, the final External Framework DevTools inspector, security capability hardening or migration automation. Those remain governed by Phases 11, 12, 14, 15 and 17.
