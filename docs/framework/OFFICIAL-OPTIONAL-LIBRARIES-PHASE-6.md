# Official Optional Libraries — Phase 6 Svelte extraction

Phase 6 moves concrete Svelte ownership out of the VX foundation and into the official optional package `@vx-foundation/svelte`.

## Fidelity note

This document describes the repository after Phase 6. Svelte is now an official optional library with an explicit External Framework Adapter ABI entry. The compiler and bundler still contain the legacy `.svelte -> svelte` and `usage.svelte` selectors until Phases 8 and 9. The closed `react | vue | svelte` framework union remains in neutral interop infrastructure until Phase 7. Phase 6 does not claim that those later cleanup phases are already complete.

## User installation contract

A VX application that chooses Svelte installs one package:

```bash
npm install @vx-foundation/svelte
```

The application author does not manually add `svelte` or `@sveltejs/vite-plugin-svelte` to assemble the integration. The official package owns the Svelte runtime, compiler and Vite integration it needs. A Pure VX application installs none of these packages.

## Package metadata

`@vx-foundation/svelte` declares `package.json#vx.optionalLibrary` with `kind: external-framework`, official VX authority metadata, adapter ABI version `1`, adapter entrypoint `./adapter`, and the current VX 0.2 compatibility window. The package owns `.svelte` sources. Source-file discovery is still the legacy selector path until Phase 8; metadata remains the target registry identity contract.

## Public entries

The library exposes:

- `@vx-foundation/svelte` — integration identity and public helpers;
- `@vx-foundation/svelte/adapter` — neutral `ExternalFrameworkAdapter` descriptor;
- `@vx-foundation/svelte/client` — mount, hydration, update and destroy bridge;
- `@vx-foundation/svelte/server` — Svelte server rendering below the VX External boundary;
- `@vx-foundation/svelte/vite` — native Svelte Vite tooling owned by the integration;
- `@vx-foundation/svelte/testing` — dependency-injected lifecycle bridge used by contract tests.

## Adapter capabilities

The adapter declares all seven capabilities defined by the Phase 1 ABI: `compile`, `transform`, `ssr`, `hydration`, `hmr`, `source-map`, and `diagnostics`.

The foundation receives only the neutral request/result shapes. It does not receive privileged Svelte compiler internals, process access, environment access or arbitrary filesystem capabilities through the adapter contract.

## Compiler ownership

`packages/svelte/src/compiler.ts` owns `.svelte` compilation for the neutral adapter contract. It calls the Svelte compiler with client generation, surfaces compiler warnings/errors as VX adapter diagnostics and forwards or generates source maps. The neutral compile result transports JavaScript plus dependency/diagnostic metadata.

Full development transforms, native HMR integration and style handling continue through `@vx-foundation/svelte/vite`, which is owned by the same optional library. The central bundler still selects that tooling through `usage.svelte` until Phase 9.

## Browser lifecycle and hydration

The old `packages/interop/src/svelte.ts` bridge is removed. `@vx-foundation/runtime/client` no longer reexports `createSvelteIsland`.

The current bundler wrapper imports `@vx-foundation/svelte/client`. The package owns Svelte's `mount`, `hydrate` and `unmount` runtime calls internally. The compatibility bridge preserves the previous update behavior: a supplied updater is preferred, legacy `$set` remains recognized, and the current generated wrapper opts into remount-on-update when neither contract exists. Remounting resets component-local state and is therefore explicit in the integration contract rather than hidden in VX core.

## SSR ownership

Svelte SSR is implemented by `@vx-foundation/svelte/server` using the server-only Svelte render API. The adapter's SSR hook lazy-loads the server helper and resolves the requested module export. VX retains ownership of Router, request lifecycle, server lifecycle, serialization and the External island boundary.

## HMR and source maps

The optional package owns a neutral HMR plan for `.svelte` sources and a source-map hook. During the transitional architecture, native Svelte HMR and Vite transformation still come from `@vx-foundation/svelte/vite`. Phase 9 replaces the remaining central `usage.svelte` switch with adapter-provided bundler capabilities.

## Diagnostics

Phase 6 includes diagnostics such as:

- `VX_EXTERNAL_FRAMEWORK_NOT_ENABLED`;
- `VX_SVELTE_SOURCE_EXTENSION_UNSUPPORTED`;
- `VX_EXTERNAL_TOOLCHAIN_INVALID`;
- `VX_SVELTE_SSR_MODULE_INVALID`;
- `VX_SVELTE_SSR_EXPORT_INVALID`;
- `VX_SVELTE_SSR_EXPORT_MISSING`;
- `VX_SVELTE_COMPILE_ERROR`;
- compiler warning diagnostics under the `VX_SVELTE_*` namespace.

## What remains legacy after Phase 6

Phase 6 intentionally leaves the following concerns for their dedicated phases:

- the closed framework union and remaining concrete framework naming in interop contracts belongs to Phase 7;
- `.tsx/.jsx/.vue/.svelte` compiler source selection remains until Phase 8;
- `usage.react`, `usage.vue`, `usage.svelte` and central bundler framework switching remain until Phase 9;
- application dependency/template enforcement is completed in Phases 10 and 11;
- common import/conflict diagnostics are completed in Phase 12;
- the common External Framework DevTools panel belongs to Phase 14;
- capability security hardening belongs to Phase 15.

## DevTools applicability

Phase 6 does not add a Svelte-specific DevTools panel. The architecture requires the eventual DevTools surface to consume the common External Framework protocol, not concrete framework internals. That common inspector remains Phase 14 work after React, Vue and Svelte all share the neutral telemetry path.

## Release gate

Phase 6 ships implementation, tests, canonical documentation, generated `apps/docs` evidence, an application manifest example, diagnostics, explicit DevTools applicability and a release gate. The gate verifies metadata, dependency ownership, all seven adapter capabilities, retirement of the old Svelte bridge, bundler routing through the official package and preservation of the P7/P8/P9 phase boundaries.
