# Official Optional Libraries — Phase 0 coupling audit

Phase 0 freezes the **current VX 0.2.0 coupling map** before React, Vue, and Svelte are extracted into official optional libraries. This phase changes no application runtime behavior. Its purpose is to make the extraction measurable, reviewable, and fail-closed.

The target architecture is: Pure VX by default, `@vx-foundation/pwa` as the first official optional library, and later `@vx-foundation/react`, `@vx-foundation/vue`, and `@vx-foundation/svelte` as independently installed official integrations. The compiler, bundler, runtime, Router, Server, Render Fabric, Widgets, and Tooling must not load a concrete external framework merely because VX knows how to support it.

> **Fidelity note:** VX 0.2.0 has **not yet completed** the React/Vue/Svelte extraction. The current implementation still recognizes their extensions and native toolchains in central packages. Therefore the one-command optional-library installation model is a target for later phases, not a current 0.2.0 capability.

## Phase 0 deliverables

- executable scanner: `scripts/architecture/official-optional-libraries-audit.mjs`;
- frozen machine-readable baseline: `quality/official-optional-libraries/phase0-coupling-baseline.json`;
- architecture tests: `tests/architecture/official-optional-libraries-phase0.test.mjs`;
- release verifier: `scripts/verify-official-optional-libraries-phase0.mjs`;
- generated portal page under `/internals/official-optional-libraries-phase-0`;
- target example under `quality/official-optional-libraries/examples/`;
- explicit Phase 0 diagnostics and release-gate wiring.

## Frozen current-state result

The audit currently finds **49 files with framework-specific knowledge** and **37 files participating in the external-island protocol**. The JSON baseline is the authoritative complete inventory; this document explains what those references mean architecturally.

| Area | Framework-specific files | Meaning |
|---|---:|---|
| `apps-docs` | 13 | Generated/current documentation describing the old automatic multi-framework behavior. |
| `benchmark` | 1 | Public benchmark protocol contains framework-specific comparison vocabulary. |
| `bundler` | 2 | Central Vite integration detects frameworks, loads native plugins, and generates concrete wrappers. |
| `compiler` | 4 | Resolver/type checker/project compiler hardcode external extensions or framework identity. |
| `devtools` | 1 | Protocol exposes a closed React/Vue/Svelte union. |
| `docs` | 9 | Canonical docs describe the current automatic integration and framework-specific behavior. |
| `interop` | 7 | Neutral concepts and concrete framework adapters are still mixed in one package. |
| `release` | 2 | Public API snapshots expose the existing framework-specific surface. |
| `runtime` | 2 | Runtime descriptor validation/reexports still know concrete frameworks. |
| `tests` | 1 | Current integration tests prove the old three-framework implementation. |
| `types` | 1 | Public IR uses a closed external-framework union. |
| `verification-scripts` | 6 | Repository gates currently verify the old concrete multi-framework behavior. |

### Full framework-specific file inventory

#### apps-docs

- `apps/docs/scripts/verify-interop-documentation.mjs`
- `apps/docs/src/content/index.ts`
- `apps/docs/src/pages/compiler/project-compilation/page.vx`
- `apps/docs/src/pages/devtools/hydration-and-islands/page.vx`
- `apps/docs/src/pages/language/imports-and-modules/page.vx`
- `apps/docs/src/pages/packages/interop/page.vx`
- `apps/docs/src/pages/project/multi-framework-interop/page.vx`
- `apps/docs/src/pages/project/page.vx`
- `apps/docs/src/pages/project/vx-1-0-readiness/page.vx`
- `apps/docs/src/pages/reference/language/javascript-interoperability/page.vx`
- `apps/docs/src/pages/reference/language/page.vx`
- `apps/docs/src/pages/widgets/guide/external/page.vx`
- `apps/docs/src/pages/widgets/page.vx`

#### benchmark

- `packages/benchmark/src/protocol.ts`

#### bundler

- `packages/bundler/src/interop.ts`
- `packages/bundler/src/plugin.ts`

#### compiler

- `packages/compiler/src/analyze/type-checker.ts`
- `packages/compiler/src/components/resolver.ts`
- `packages/compiler/src/project.ts`
- `packages/compiler/src/typecheck/virtual-ts.ts`

#### devtools

- `packages/devtools/src/protocol.ts`

#### docs

- `docs/MULTI_FRAMEWORK_INTEROP.md`
- `docs/RENDER-FABRIC.md`
- `docs/VX-1.0-READINESS.md`
- `docs/compiler/project-compilation.md`
- `docs/devtools/hydration-and-islands.md`
- `docs/language/imports-and-modules.md`
- `docs/performance/PUBLIC-BENCHMARKS.md`
- `docs/spec/javascript-interoperability.md`
- `docs/widgets/manual/external.md`

#### interop

- `packages/interop/README.md`
- `packages/interop/package.json`
- `packages/interop/src/external.ts`
- `packages/interop/src/framework.ts`
- `packages/interop/src/react.ts`
- `packages/interop/src/svelte.ts`
- `packages/interop/src/vue.ts`

#### release

- `release/api-baseline.json`
- `release/public-api.json`

#### runtime

- `packages/runtime/src/client.ts`
- `packages/runtime/src/external-islands.ts`

#### tests

- `packages/interop/test/interop.test.ts`

#### types

- `packages/types/src/component-ir.ts`

#### verification-scripts

- `scripts/repository-policy/config.mjs`
- `scripts/security/phase20-security.mjs`
- `scripts/verify-multi-framework-interop.mjs`
- `scripts/verify-phase20-runtime.mjs`
- `scripts/verify-phase20.mjs`
- `scripts/verify-phase22.mjs`

## Layer-by-layer findings

### Compiler and resolver

The compiler currently knows that `.tsx`/`.jsx` means React, `.vue` means Vue, and `.svelte` means Svelte. That knowledge appears in module resolution, type-checking diagnostics, external component descriptors, project revision fingerprints, and client/server code generation. The future compiler must keep only the neutral `External` boundary and adapter-provided source ownership.

Important current touchpoints include `packages/compiler/src/components/resolver.ts`, `packages/compiler/src/analyze/type-checker.ts`, `packages/compiler/src/project.ts`, `packages/compiler/src/codegen/dom-emitter.ts`, and `packages/compiler/src/codegen/server.ts`.

### Bundler and dev server

`packages/bundler/src/interop.ts` currently detects reachable framework usage, validates project-installed runtimes, imports `@vitejs/plugin-react`, `@vitejs/plugin-vue`, or `@sveltejs/vite-plugin-svelte`, and emits concrete wrapper modules. `packages/bundler/src/build.ts` and `packages/bundler/src/dev-server.ts` activate that loader. This is the central coupling that later moves behind the Optional Library Registry.

### `packages/interop`

The package already contains valuable neutral contracts—serialization, external island strategies, mount/update/destroy shape, and custom-element lifecycle support—but it also owns concrete `react.ts`, `vue.ts`, `svelte.ts`, extension detection, and a closed framework union. Phase 0 classifies these separately so later phases can preserve the neutral half while moving concrete adapters into official optional libraries.

### Runtime, SSR, hydration, and client activation

VX already has a useful separation in which server code renders the VX-owned external host/fallback and island registration rather than executing framework source directly. That behavior must survive. However, the runtime descriptor and validation still contain a concrete three-framework union, and `packages/runtime/src/client.ts` reexports the concrete adapter factories from `@vx-foundation/interop`.

Hydration timing is reported through `hydration.external-island`, and runtime activation resolves `__vxExternal` modules with `mountExternal`. These are preservation contracts, not reasons to keep concrete framework names in the foundation.

### HMR

The current bundler deliberately leaves native framework HMR to the native Vite plugin and only reports an `hmr-native-toolchain`/`native-toolchain` event into VX development tooling. Later adapters must retain that ownership model while the central bundler only consumes a neutral HMR contribution contract.

### DevTools

The present protocol has `framework: 'react' | 'vue' | 'svelte'`. Later phases must replace that closed union with adapter identity/metadata supplied by the Optional Library Registry. The observable behavior to preserve is: active integration, island identity/source, hydration state/timing, HMR ownership, diagnostics, and later cost/lazy-island data.

### CLI and templates

Phase 0 found **no direct React/Vue/Svelte coupling** in the current scaffold implementation (`packages/core/src/cli/scaffold`, `packages/core/templates`, and `packages/create-vx/src`). This is a positive baseline: `create-vx` is already Pure VX in terms of direct framework-specific knowledge. Later phases should extend this through an explicit user choice rather than adding autodetection.

### Server package

`@vx-foundation/server` itself has no direct framework-specific knowledge in the P0 baseline. External SSR behavior is emitted by compiler server code and uses neutral runtime/server serialization helpers. This separation should be preserved.

## Neutral protocol touchpoints

The second audit set records files that participate in the current external-island protocol even when they do not name a concrete framework. These are the places most likely to require ABI/registry migration rather than deletion.

### apps-docs

- `apps/docs/scripts/verify-interop-documentation.mjs`
- `apps/docs/src/content/index.ts`
- `apps/docs/src/pages/compiler/project-compilation/page.vx`
- `apps/docs/src/pages/devtools/hydration-and-islands/page.vx`
- `apps/docs/src/pages/packages/bundler/page.vx`
- `apps/docs/src/pages/packages/compiler/page.vx`
- `apps/docs/src/pages/packages/interop/page.vx`
- `apps/docs/src/pages/packages/runtime/page.vx`
- `apps/docs/src/pages/packages/types/page.vx`
- `apps/docs/src/pages/project/multi-framework-interop/page.vx`

### bundler

- `packages/bundler/src/build.ts`
- `packages/bundler/src/index.ts`
- `packages/bundler/src/interop.ts`
- `packages/bundler/src/plugin.ts`

### compiler

- `packages/compiler/src/codegen/component-module.ts`
- `packages/compiler/src/codegen/dom-emitter.ts`
- `packages/compiler/src/codegen/dom.ts`
- `packages/compiler/src/codegen/server.ts`
- `packages/compiler/src/components/codegen-context.ts`
- `packages/compiler/src/components/resolver.ts`
- `packages/compiler/src/project.ts`

### dev-server

- `packages/bundler/src/dev-server.ts`

### devtools

- `packages/devtools/src/protocol.ts`

### docs

- `docs/MULTI_FRAMEWORK_INTEROP.md`
- `docs/compiler/project-compilation.md`
- `docs/devtools/hydration-and-islands.md`

### interop

- `packages/interop/src/external.ts`

### release

- `release/api-baseline.json`
- `release/public-api.json`

### runtime

- `packages/runtime/src/client.ts`
- `packages/runtime/src/external-islands.ts`
- `packages/runtime/src/islands.ts`
- `packages/runtime/src/server.ts`

### tests

- `packages/interop/test/interop.test.ts`

### types

- `packages/types/src/component-ir.ts`
- `packages/types/src/index.ts`

### verification-scripts

- `scripts/verify-multi-framework-interop.mjs`
## Contracts that must survive extraction

| Contract | Current owner | Future owner | Required preservation |
|---|---|---|---|
| `external-source-resolution` | compiler | external-island-protocol + selected official adapter | Explicit imports remain canonicalized, project-contained and auditable; framework extension knowledge moves out of compiler core. |
| `external-component-descriptor` | types + compiler | neutral external-island protocol | Stable external module identity, authored source, resolved source, export contract and adapter identity must remain available without a closed React/Vue/Svelte union in the foundation. |
| `external-widget-boundary` | compiler | compiler neutral boundary | External components stay behind the VX External widget and cannot silently become native VX widgets. |
| `serialization-boundary` | interop | neutral interop infrastructure | Props remain bounded, plain, deterministic and JSON-shaped across server/client boundaries. |
| `hydration-strategies` | interop + compiler + runtime | neutral external-island protocol | load, lazy, idle, visible, interaction and none keep their current VX-owned scheduling semantics. |
| `mount-update-destroy-lifecycle` | interop + runtime | neutral lifecycle contract + official adapter | Adapters expose deterministic mount, prop update and destroy behavior; framework-specific mechanics move to the selected optional library. |
| `event-bridge` | compiler + runtime | neutral external-island protocol | Functions do not cross serialized props; VX event bindings continue through the separate callback bridge with collision protection. |
| `ssr-host-boundary` | compiler + runtime/server | VX compiler/runtime neutral boundary | SSR renders the VX-owned host/fallback and island registration without executing framework source in the central server compiler path. |
| `client-activation` | runtime | runtime neutral adapter registry | Hydration/activation resolves external modules through a stable module contract and remains disposable/updateable. |
| `hmr-native-ownership` | bundler | optional adapter + neutral HMR reporting hook | Framework source HMR remains owned by the native integration while VX observes and reports the update without replacing its semantics. |
| `source-revision-fingerprint` | compiler | compiler neutral external-source fingerprint contract | Changes to reachable external source continue invalidating the owning VX revision deterministically. |
| `toolchain-loading` | bundler + dev-server | selected official optional library | Only the selected adapter may contribute its compiler/bundler integration; the foundation must not autodetect or load React/Vue/Svelte plugins. |
| `devtools-observability` | devtools + bundler + runtime | neutral DevTools protocol + adapter metadata | VX can report active adapter, island source, lifecycle/hydration state, timing, HMR ownership and diagnostics without a hardcoded three-framework union. |
| `router-ownership` | VX router/rendering architecture | unchanged VX foundation | External frameworks never replace VX Router, Forms, Render Fabric, Server or runtime ownership. |
| `security-and-containment` | compiler resolver + interop | neutral protocol + adapter validation | Canonical path containment, serializable boundary validation and explicit adapter identity remain fail-closed. |
| `migration-diagnostics` | compiler/bundler diagnostics | optional library registry + migration layer | Existing projects receive actionable diagnostics/migration guidance instead of silent framework activation or unexplained breakage. |

The evidence paths for every contract are stored in `phase0-coupling-baseline.json` and are verified to exist by the release gate.

## Current diagnostics captured by the audit

These are **existing** diagnostics in the 0.2.0 integration and therefore part of migration compatibility evidence:

- `VX_EXTERNAL_BOUNDARY_REQUIRED`
- `VX_EXTERNAL_CLIENT_STRATEGY`
- `VX_EXTERNAL_COMPONENT_IMPORT`
- `VX_EXTERNAL_COMPONENT_REQUIRED`
- `VX_EXTERNAL_DEFAULT_IMPORT_REQUIRED`
- `VX_EXTERNAL_EVENT_DISABLED`
- `VX_EXTERNAL_EVENT_PROP_CONFLICT`
- `VX_EXTERNAL_NAMED_IMPORT_UNSUPPORTED`
- `VX_EXTERNAL_RESOLUTION`
- `VX_EXTERNAL_RUNTIME_MISSING`
- `VX_EXTERNAL_TOOLCHAIN_INVALID`
- `VX_EXTERNAL_TOOLCHAIN_MISSING`

## Reserved diagnostics for later extraction phases

Phase 0 reserves names for the target architecture but does not claim they are emitted by the current runtime/compiler yet:

- `VX_EXTERNAL_FRAMEWORK_NOT_ENABLED`
- `VX_EXTERNAL_FRAMEWORK_CONFLICT`
- `VX_EXTERNAL_ADAPTER_ABI_MISMATCH`
- `VX_EXTERNAL_SOURCE_OWNED_BY_OTHER_ADAPTER`
- `VX_EXTERNAL_ADAPTER_VERSION_INCOMPATIBLE`
- `VX_EXTERNAL_LEGACY_INTEGRATION_DETECTED`

The expected semantics are: explicit not-enabled errors instead of magic activation, single-adapter conflict detection, adapter ABI compatibility checks, source-extension ownership conflicts, adapter/framework version compatibility, and actionable detection of legacy projects.

## Phase 0 audit diagnostics

- `VX_OPTIONAL_LIBRARY_AUDIT_DRIFT`
- `VX_OPTIONAL_LIBRARY_AUDIT_UNMAPPED_COUPLING`
- `VX_OPTIONAL_LIBRARY_AUDIT_CONTRACT_MISSING`
- `VX_OPTIONAL_LIBRARY_AUDIT_PURE_VX_BASELINE_BROKEN`

These diagnostics belong to the architecture/release verifier. They ensure that new coupling cannot be introduced silently and that the frozen P0 inventory cannot drift without an explicit architectural update.

## Extraction boundaries established by P0

### Must become neutral foundation infrastructure

- `External` widget semantics;
- external module identity and adapter ABI identity;
- adapter registry / Optional Library Registry contract;
- lifecycle contract: mount, update, destroy;
- serialized props boundary and event bridge;
- hydration strategy contract;
- SSR host/fallback and island registration;
- external-source revision fingerprinting;
- HMR/reporting hook;
- DevTools metadata/measurement contract;
- diagnostics transport and source ownership reporting.

### Must leave the foundation

- `.tsx`/`.jsx` → React ownership rules;
- `.vue` → Vue ownership rules;
- `.svelte` → Svelte ownership rules;
- direct React/Vue/Svelte runtime imports;
- direct Vite plugin imports for those frameworks;
- concrete React/Vue/Svelte mount/hydration/update implementations;
- closed framework unions in public runtime/DevTools/type contracts;
- central auto-detection that activates a framework from a discovered file.

## One external framework per application

The P0 architecture decision records `singleExternalFrameworkPerApplication: true`. Later registry/CLI phases must reject simultaneous React + Vue, React + Svelte, or Vue + Svelte adapter activation with an explicit diagnostic. PWA is not an external UI framework adapter and is independent of this restriction.

## Migration requirement

Because current VX 0.2.0 projects can rely on automatic `.tsx`, `.jsx`, `.vue`, or `.svelte` recognition, later extraction phases must not delete the legacy path without guidance. The migration layer must identify which official adapter is required, produce an actionable diagnostic, and preferably offer an automated manifest/config migration. Only after all three adapters pass equivalence gates may the hardcoded branches be removed from the foundation.

## Release gate

Run:

```text
pnpm test:optional-libraries:phase0
pnpm verify:optional-libraries:phase0
```

The verifier fails when framework-specific coupling is added or removed without updating the audited baseline, when a protocol touchpoint drifts, when Pure VX scaffolding acquires concrete framework dependencies, when preservation evidence disappears, or when Phase 0 delivery evidence is incomplete.

The Stable release gate also executes the P0 verifier. Future phases must append their own evidence to `quality/official-optional-libraries/phase-delivery-contract.json` rather than weakening P0.

## What Phase 0 intentionally does not do

- it does not create `@vx-foundation/react`, `@vx-foundation/vue`, or `@vx-foundation/svelte`;
- it does not change current application compilation behavior;
- it does not remove current adapters or exports;
- it does not add the Optional Library Registry implementation;
- it does not change DevTools UI;
- it does not claim one-command framework installation is already available.

Those changes belong to subsequent implementation phases. Phase 0 exists so each of them can prove that behavior was moved behind a contract rather than accidentally lost.
