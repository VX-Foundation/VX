# Official Optional Libraries — Phase 4 React extraction

Phase 4 creates `@vx-foundation/react` as the first concrete external-framework Official Optional Library and moves the current React runtime/toolchain ownership out of the VX foundation.

## Fidelity note

This document describes the Phase 4 repository state. React extraction is now real, but the broader migration is not complete. The compiler still contains the legacy `.tsx/.jsx -> react` selector until Phase 8, and the bundler still contains the legacy `usage.react` branch until Phase 9. Those selectors no longer own the React runtime bridge or require the application to install React's runtime/tooling packages manually.

Vue and Svelte remain on their legacy paths until Phases 5 and 6.

## User installation contract

A VX application that chooses React installs one integration package:

```bash
npm install @vx-foundation/react
```

The application does not manually add:

```text
react
react-dom
@vitejs/plugin-react
typescript
```

Those technical dependencies are owned by `@vx-foundation/react`. The TypeScript dependency is used internally by the neutral adapter compile/transform hooks; the application is not required to assemble a React compiler pipeline manually.

A Pure VX project continues to install none of them.

## Package identity

`packages/react/package.json` declares:

```text
name: @vx-foundation/react
kind: external-framework
adapter ABI: 1
adapter entrypoint: ./adapter
VX compatibility: >=0.2.0 and <0.3.0
```

The package is therefore discovered through the Phase 2 metadata contract rather than because a `.tsx` file happens to exist.

## Public package entries

Phase 4 publishes these integration-owned entrypoints:

- `@vx-foundation/react` — package-level public surface;
- `@vx-foundation/react/adapter` — neutral `ExternalFrameworkAdapter` identity;
- `@vx-foundation/react/client` — React browser mount/hydration bridge;
- `@vx-foundation/react/server` — React server-rendering helper owned by the integration;
- `@vx-foundation/react/vite` — native React Vite toolchain factory;
- `@vx-foundation/react/testing` — dependency-injected lifecycle bridge used by compatibility tests.

No application code needs to import these low-level entries for ordinary VX External islands. They are integration/runtime contracts.

## React source ownership

The adapter declares ownership of:

```text
.tsx
.jsx
```

This is metadata on the React adapter. In Phase 4, the legacy compiler resolver still recognizes those extensions directly so existing behavior is preserved while extraction proceeds.

Phase 8 removes that hardcoded selector and asks the enabled adapter registry instead.

## Runtime bridge extraction

Before Phase 4, React mount/update/unmount behavior lived in:

```text
packages/interop/src/react.ts
```

That file is removed.

`@vx-foundation/interop` no longer exports:

```text
@vx-foundation/interop/react
```

and `@vx-foundation/runtime/client` no longer reexports `createReactIsland` from that legacy path.

The concrete bridge now lives under:

```text
packages/react/src/testing.ts
packages/react/src/client.ts
```

The production client entry owns real React/React DOM dependencies. The testing entry keeps the lifecycle contract dependency-injected so mount, hydration, update, and unmount semantics can be verified without embedding React into the foundation test harness.

## Browser mount and hydration

The client entry owns:

```text
React.createElement
react-dom/client#createRoot
react-dom/client#hydrateRoot
```

The bridge keeps the VX host element outside the React subtree. React owns only rendering below that External boundary.

The instance contract remains:

```text
mount
update
destroy
```

VX still owns scheduling, host creation, serialization, External event bridging, island activation strategy, cleanup orchestration, and global application lifecycle.

## Bundler ownership

The React-specific Vite factory now lives in:

```text
packages/react/src/vite.ts
```

The VX bundler no longer asks the application for `react`, `react-dom`, or `@vitejs/plugin-react` directly.

Its temporary Phase 4 React branch resolves:

```text
@vx-foundation/react/vite
```

and invokes `createReactVitePlugin()`.

This preserves native React compilation, JSX/TSX transformation, Fast Refresh/HMR, and source-map behavior through the integration-owned native toolchain while the generic bundler routing work remains deferred to Phase 9.

## Generated External wrapper

The generated React External module no longer emits imports such as:

```text
react
react-dom/client
@vx-foundation/runtime/client#createReactIsland
```

It imports the component source and:

```text
@vx-foundation/react/client
```

The wrapper therefore points at the official optional integration as the concrete runtime owner.

## Server ownership

The current VX External SSR boundary remains VX-owned. The central server compiler does not start executing arbitrary React source simply because Phase 4 exists.

The optional package owns the public React server helper based on its own `react-dom/server` dependency:

```text
@vx-foundation/react/server
```

Its neutral adapter `ssr` hook lazily enters an internal module loader only when VX explicitly invokes the granted SSR capability. That helper resolves the requested export and renders it through the package-owned React server runtime. This creates a concrete SSR implementation destination without moving Router, request lifecycle, route matching, or the application server into React. The final common SSR/island/hydration orchestration remains Phase 13 work.

## Adapter ABI usage

The React package exports an ABI v1 `ExternalFrameworkAdapter` with:

```text
id: @vx-foundation/react
extensions: .tsx, .jsx
capabilities:
  compile
  transform
  ssr
  hydration
  hmr
  source-map
  diagnostics
```

All seven Phase 1 capabilities therefore have a concrete React-owned implementation in Phase 4:

- `compile` transpiles JSX/TSX to JavaScript through the compiler dependency owned by `@vx-foundation/react` and returns diagnostics plus a source map;
- `transform` provides the same integration-owned JSX/TSX transformation boundary for a neutral host transform stage;
- `ssr` lazily loads the React server helper and renders the requested module export below the VX External boundary;
- `hydration` reports `@vx-foundation/react/client` and its mount export;
- `hmr` accepts React-owned sources and returns deterministic invalidation information for non-React dependencies while the package-owned Vite plugin continues to provide Fast Refresh in the current build path;
- `source-map` validates an existing v3 source map or emits a deterministic line-level identity map when no prior map exists;
- `diagnostics` reports invalid source ownership through the common adapter diagnostic shape.

The adapter lazily imports compiler, SSR, and HMR implementation modules so loading adapter metadata does not eagerly execute those capabilities. Phase 2 discovery still reads package metadata only and does not import the adapter at all.

The current Phase 4 bundler path continues to use `@vx-foundation/react/vite` for native Vite transformation, Fast Refresh, and production source maps. The neutral adapter hooks are now complete so Phases 8 and 9 have a real destination when the legacy compiler/bundler selectors are removed; Phase 4 does not prematurely switch those selectors.

## Diagnostics

Phase 4 governs these React extraction diagnostics:

- `VX_EXTERNAL_FRAMEWORK_NOT_ENABLED` — reachable React source was selected by the current legacy graph but `@vx-foundation/react` is not installed;
- `VX_REACT_SOURCE_EXTENSION_UNSUPPORTED` — the React adapter receives a diagnostic request for a source extension it does not own;
- `VX_EXTERNAL_TOOLCHAIN_INVALID` — the installed React integration does not expose the expected native Vite toolchain factory.

The full cross-integration diagnostic experience, including active integration and conflicting source ownership, is completed in Phase 12.

## Missing integration behavior

When the current legacy selector reaches a React External island but the package is absent, the bundler now fails with `VX_EXTERNAL_FRAMEWORK_NOT_ENABLED` and tells the user to install the official integration package.

It does not instruct the user to assemble React, React DOM, and the Vite plugin manually.

## Foundation dependency isolation

The following foundation packages must not directly depend on React technology:

```text
@vx-foundation/core
@vx-foundation/compiler
@vx-foundation/bundler
@vx-foundation/runtime
@vx-foundation/interop
```

Phase 4 tests verify that `react`, `react-dom`, `@vitejs/plugin-react`, and the React adapter's compiler dependency are owned by the optional React integration rather than by the VX foundation packages.

## What remains legacy after Phase 4

The extraction deliberately does not perform later cleanup work early.

Still present:

- `.tsx/.jsx -> react` mapping in compiler resolution;
- `ExternalFramework` closed unions containing `react`;
- `usage.react` in bundler framework usage detection;
- the React branch in bundler wrapper/toolchain selection;
- common runtime descriptors that still enumerate React/Vue/Svelte;
- current DevTools framework union;
- legacy documentation sections that cover mixed-framework behavior until Vue/Svelte extraction is complete.

These are tracked by the Phase 0 audit and have explicit future phases.

## Router, Forms and Render Fabric remain VX

Installing the React integration does not replace or fork VX architecture.

React does not become the owner of:

- routing;
- layouts;
- Forms/actions;
- server request lifecycle;
- Render Fabric;
- VX scheduling;
- External island activation policy;
- application-level hydration policy;
- global HMR orchestration.

The integration is a component/island boundary only.

## DevTools applicability

Phase 4 does not add a React-specific DevTools inspector.

The final `External Framework` area belongs to Phase 14 and consumes neutral telemetry from the common protocol. Building a React-only inspector now would recreate the coupling this migration is intended to remove.

Existing External island/hydration telemetry remains intact during the extraction.

## Compatibility test coverage

Phase 4 includes tests for:

- official package metadata and ABI entrypoint;
- one-install dependency ownership;
- removal of the legacy interop/runtime React bridge;
- generated wrapper ownership;
- browser hydration/update/unmount lifecycle;
- server helper and adapter SSR ownership;
- all seven neutral adapter capabilities;
- JSX/TSX compiler/transform and source-map ownership;
- HMR-plan ownership plus Vite toolchain ownership;
- frozen-lock roots for the complete React integration toolchain;
- missing-integration diagnostic presence;
- preservation of the Phase 8/9 legacy selectors until their scheduled cleanup.

The broader Pure VX/React/Vue/Svelte browser matrix is Phase 16.

## Machine-readable evidence

The release contract is:

```text
quality/official-optional-libraries/phase4-react-extraction-contract.json
```

The application dependency example is:

```text
quality/official-optional-libraries/examples/phase4-react-application.json
```

## Release gate

Phase 4 is gated by:

```bash
pnpm test:optional-libraries:phase4
pnpm verify:optional-libraries:phase4
```

It also participates in `verify:conformance` and `release:stable:check`.

## Next phase

Phase 5 extracts Vue into `@vx-foundation/vue` using the same architecture and quality contract while keeping the React package independent and the VX foundation neutral.
