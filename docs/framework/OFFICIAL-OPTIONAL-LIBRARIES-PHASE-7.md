# Official Optional Libraries — Phase 7 neutral interop cleanup

Phase 7 removes concrete external-framework knowledge from `@vx-foundation/interop` and from the shared runtime identity contract that feeds it. The result is a neutral External Island infrastructure: VX owns the boundary and lifecycle contract, while each Official Optional Library owns its concrete runtime and toolchain.

## Fidelity note

This document describes the repository after Phase 7. React, Vue, and Svelte have already moved to their respective optional packages in Phases 4–6. Phase 7 does **not** claim that compiler or bundler autodetection has been removed: the compiler extension selector remains until Phase 8 and the bundler `usage.*` selector remains until Phase 9.

## What is neutral now

`packages/interop` contains no closed list of concrete external framework names. Its responsibilities are limited to:

- the versioned `ExternalFrameworkAdapter` ABI;
- Official Optional Library registry contracts;
- the zero-or-one external-framework application state;
- external-island lifecycle interfaces and custom-element bridging;
- serialization and cloning boundaries for island props;
- hydration-strategy normalization;
- JavaScript/TypeScript interoperability contracts and package resolution;
- common diagnostics and fail-closed validation.

The package no longer contains source-extension rules such as `.tsx`, `.jsx`, `.vue`, or `.svelte`, and it no longer exposes `detectExternalFramework()`.

## Opaque external identity

The shared component IR now exports `ExternalFrameworkId` as an opaque string identity instead of the old closed union. `ExternalComponentDescriptor.framework` carries that opaque identity through the VX graph without requiring interop, runtime, or DevTools transport to know a concrete framework catalog.

`ExternalFramework` remains temporarily as a deprecated source-compatible alias to `ExternalFrameworkId`; it is no longer a concrete union.

This is intentionally a transport identity, not an instruction for VX to guess an integration. Registry metadata and adapter ownership remain the authority.

## Runtime validation

`mountExternalIsland()` still belongs to VX because scheduling, activation, serialization, event bridging, disposal, and hydration timing are VX responsibilities. The runtime now validates only the shape of the opaque adapter identity. It does not contain a whitelist of concrete frameworks.

The runtime receives an already-resolved external module. It does not discover packages, infer toolchains, or select an adapter by extension.

## DevTools transport

Phase 7 neutralizes the existing DevTools protocol field to carry a generic framework/adapter identity string. This is only transport cleanup. The final `External Framework` DevTools area, including active integration, island counts, hydrated/lazy/server-only state, hydration cost and adapter diagnostics, remains Phase 14 work.

## What left `packages/interop`

Concrete bridge implementations were already retired during extraction:

- React bridge ownership moved in Phase 4;
- Vue bridge ownership moved in Phase 5;
- Svelte bridge ownership moved in Phase 6.

Phase 7 removes the remaining architectural knowledge: the closed framework union and the extension-to-framework detector.

The official optional packages continue to own their own identities, runtimes, compilers, SSR helpers, HMR logic, source maps, diagnostics and Vite tooling. Concrete names are valid inside those optional packages; they are not valid inside the neutral interop foundation.

## Phase boundaries preserved

The following legacy compiler behavior intentionally remains until Phase 8:

```text
.tsx / .jsx -> legacy external framework selector
.vue        -> legacy external framework selector
.svelte     -> legacy external framework selector
```

The following bundler state intentionally remains until Phase 9:

```text
usage.react
usage.vue
usage.svelte
```

Phase 7 does not remove those branches because doing so would mix neutral interop cleanup with registry-driven compiler and bundler activation.

## Diagnostics

The Phase 7 release contract defines these architecture diagnostics:

- `VX_INTEROP_NEUTRALITY_BROKEN`
- `VX_INTEROP_CLOSED_FRAMEWORK_UNION_REMAINS`
- `VX_INTEROP_SOURCE_AUTODETECTION_REMAINS`
- `VX_INTEROP_RUNTIME_IDENTITY_NOT_NEUTRAL`
- `VX_INTEROP_PHASE_BOUNDARY_BROKEN`
- `VX_INTEROP_RELEASE_CONTRACT_MISSING`
- `VX_INTEROP_TEST_FAILURE`

These are release/governance diagnostics. Application-facing adapter-selection diagnostics continue to be implemented in the phases that own activation and imports.

## Example boundary

The P7 example deliberately uses a made-up adapter identity rather than one of the official integrations:

```json
{
  "id": "vx:external:example",
  "framework": "@example/adapter",
  "source": "./Card.ext",
  "exportName": "default"
}
```

The important property is that neutral interop transports the identity without interpreting it.

## Release gate

Phase 7 ships implementation, tests, canonical documentation, generated `apps/docs`, an example, diagnostics, explicit DevTools applicability and a release gate. The gate scans the entire `packages/interop` source/test/package surface for forbidden concrete framework identities, verifies that shared runtime/types/DevTools identity is generic, and separately verifies that the Phase 8 and Phase 9 legacy selectors still exist.

Phase 7 is included in both `verify:conformance` and `release:stable:check`.

## What Phase 7 intentionally does not do

Phase 7 does not remove compiler source-extension autodetection, does not remove bundler `usage.*` switches, does not activate adapters from the registry, does not create CLI migration behavior, and does not build the final External Framework DevTools panel. Those responsibilities remain in their dedicated phases.
