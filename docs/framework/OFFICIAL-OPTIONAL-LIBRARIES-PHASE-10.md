# Official Optional Libraries — Phase 10 dependency isolation

Phase 10 makes the application dependency boundary enforceable. Pure VX applications do not expose external-framework packages or their technical runtime/compiler dependencies. An integrated application exposes only the selected official `@vx-foundation/*` integration; the concrete framework runtime and tooling remain owned by that optional library.

## Fidelity note

This document describes the repository after Phase 10. Compiler source ownership is registry-driven since Phase 8 and bundler toolchain selection is adapter-driven since Phase 9. Phase 10 does **not** add React/Vue/Svelte choices to `create-vx`; project-creation selection remains Phase 11 work.

## Application manifest invariant

A generated Pure VX application contains no external-framework Official Optional Library and no technical dependency encapsulated by one of those libraries.

An integrated application follows this shape:

```json
{
  "dependencies": {
    "@vx-foundation/core": "^0.2.0",
    "@vx-foundation/react": "^0.2.0"
  }
}
```

The application does not manually add `react`, `react-dom`, `@vitejs/plugin-react`, Vue/Svelte runtimes, or their Vite plugins. Those packages are implementation details of the selected official integration.

## Metadata-driven ownership

External-framework optional libraries may publish dependency-isolation metadata:

```json
{
  "vx": {
    "optionalLibrary": {
      "dependencyIsolation": {
        "encapsulatedDependencies": ["technical-package-a", "technical-package-b"]
      }
    }
  }
}
```

The shared registry validates this metadata generically. It does not contain a concrete framework dependency catalog. Every encapsulated dependency must be a real direct `dependencies` entry of the optional library that claims ownership.

## Pure VX

The four current source templates (`basic`, `starter`, `fullstack`, and `library`) are verified as Pure VX. They do not declare any external-framework integration or encapsulated technical dependency.

The P10 workspace gate also verifies that no other workspace package directly declares a technical dependency owned by an external-framework optional library, except the owner package itself.

## Integrated application contract

For an application using an external framework:

- exactly one Official External Framework integration may be present;
- the integration belongs in `dependencies` because it participates in the application runtime/build contract;
- the application must not duplicate the integration's encapsulated technical dependencies in `dependencies`, `devDependencies`, `peerDependencies`, or `optionalDependencies`;
- common VX development dependencies such as TypeScript remain allowed because they are not framework-specific encapsulated dependencies.

The existing Phase 3 exclusivity diagnostic remains authoritative when more than one official external-framework integration is declared.

## Fail-closed diagnostics

Application dependency violations use:

- `VX_EXTERNAL_DEPENDENCY_LEAK` — a technical dependency owned by an optional library leaked into the application manifest;
- `VX_EXTERNAL_INTEGRATION_DEPENDENCY_SECTION_INVALID` — the selected integration was placed in a non-runtime dependency section;
- `VX_EXTERNAL_FRAMEWORK_CONFLICT` — more than one external-framework integration is declared.

Metadata/release governance uses:

- `VX_EXTERNAL_DEPENDENCY_ISOLATION_METADATA_MISSING`;
- `VX_EXTERNAL_DEPENDENCY_ISOLATION_METADATA_INVALID`;
- `VX_EXTERNAL_DEPENDENCY_OWNERSHIP_INVALID`;
- `VX_DEPENDENCY_ISOLATION_RELEASE_CONTRACT_MISSING`;
- `VX_DEPENDENCY_ISOLATION_PHASE10_TEST_FAILURE`.

## Compiler and bundler neutrality

Phase 10 does not reintroduce framework names or extension catalogs into the compiler or bundler. Dependency policy is derived from optional-library package metadata by release/scaffolding governance.

The invariant remains:

```text
compiler → opaque adapter/source ownership
bundler  → opaque active adapter/toolchain entrypoint
application manifest → selected official integration only
```

## Phase 11 boundary

Phase 10 proves the dependency shape before the project creator exposes the choice. `create-vx` still creates Pure VX by default and does not yet offer React, Vue or Svelte selection in this phase.

Phase 11 will add the optional project-creation choice and must consume this invariant: choosing an integration adds only its official `@vx-foundation/*` package and never the encapsulated technical dependencies.

## Release gate

The Phase 10 gate verifies that:

- every official external-framework optional library declares dependency-isolation metadata;
- every encapsulated dependency is actually owned in that library's `dependencies`;
- Pure VX templates contain no integration or technical framework dependency;
- a valid integrated manifest contains only one selected official integration at the application layer;
- all four npm dependency sections are checked for technical dependency leakage;
- integrations placed outside `dependencies` fail closed;
- multiple integrations continue to fail through `VX_EXTERNAL_FRAMEWORK_CONFLICT`;
- no workspace package other than the owner leaks an encapsulated dependency;
- Phase 8 compiler neutrality and Phase 9 bundler neutrality remain intact;
- Phase 11 project-creation selection is not pre-implemented.

## What Phase 10 intentionally does not do

Phase 10 does not add project-creation choices, final import diagnostics, SSR/hydration consolidation, the External Framework DevTools inspector, adapter security hardening, compatibility E2E, or legacy migration automation. Those remain governed by Phases 11 through 17.
