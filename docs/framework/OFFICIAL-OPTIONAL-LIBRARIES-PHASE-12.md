# Official Optional Libraries — Phase 12 import diagnostics

## Fidelity note

This document describes the repository **after Phase 12**. Compiler autodetection was removed in Phase 8, bundler autodetection in Phase 9, dependency isolation was enforced in Phase 10, and `create-vx` gained explicit framework selection in Phase 11. Phase 12 improves import failures only; it does not change adapter activation, SSR/hydration ownership, or the final DevTools inspector reserved for later phases.

## Diagnostic invariant

An external-source import failure must tell the developer four things:

1. the source file that triggered the error;
2. the Official Optional Library required by that source when it is known;
3. the integration currently active in the application, or `None (Pure VX)`;
4. a correction that preserves the one-external-framework-per-application rule.

The compiler remains framework-neutral. Concrete product hints are supplied by the VX host/CLI and are used **only to enrich diagnostics**. They never select, install, register, load, or execute an adapter.

## Pure VX importing an external source

For an official CLI build or development session, a Pure VX application importing `Counter.tsx` receives:

```text
VX_EXTERNAL_FRAMEWORK_NOT_ENABLED
Source file: .../Counter.tsx
Required integration: @vx-foundation/react
Active integration: None (Pure VX)
Correction: npm install @vx-foundation/react
```

The diagnostic does not make the installation automatically and does not load a React toolchain. It explains the explicit user action required.

The same contract applies to official Vue and Svelte source ownership.

## Source owned by another integration

If the application has `@vx-foundation/react` active and imports a `.vue` external source, the failure is:

```text
VX_EXTERNAL_SOURCE_OWNED_BY_OTHER_ADAPTER
Required integration: @vx-foundation/vue
Active integration: @vx-foundation/react
```

The correction never suggests installing both packages together. The developer must either use a source owned by the active integration or replace the active integration with the required one.

This preserves `VX_EXTERNAL_FRAMEWORK_CONFLICT` as the Phase 3 application-level exclusivity rule while giving import resolution a more precise source-ownership diagnostic.

## Host-injected diagnostic hints

The official framework choice catalog already belongs to the CLI product surface established by Phase 11. Phase 12 extends those descriptors with their owned source extensions and turns them into `externalFrameworkDiagnosticHints`.

The official path is:

```text
VX CLI product catalog
        ↓ diagnostic hints only
Core dev/build
        ↓
Dev Server / Bundler
        ↓
Compiler resolver
        ↓
ExternalFrameworkImportDiagnostic
```

The ownership decision remains separate:

```text
Official Optional Library metadata
        ↓
External Framework Application State
        ↓
active adapter source ownership
```

A hint cannot make a source valid. Only the installed and validated adapter metadata from Phases 2/3/8 can do that.

## Ambiguity fails closed

If a host supplies contradictory hints that claim the same extension for different integrations, VX emits/fails with `VX_EXTERNAL_DIAGNOSTIC_HINTS_INVALID`. The compiler does not pick the first match.

If the host has no hint for an extension, the compiler keeps the safe generic `VX_EXTERNAL_FRAMEWORK_NOT_ENABLED` diagnostic and reports `Required integration: Unknown` instead of guessing.

## Diagnostics

Phase 12 governs:

- `VX_EXTERNAL_FRAMEWORK_NOT_ENABLED`;
- `VX_EXTERNAL_SOURCE_OWNED_BY_OTHER_ADAPTER`;
- `VX_EXTERNAL_DIAGNOSTIC_HINTS_INVALID`;
- `VX_EXTERNAL_IMPORT_DIAGNOSTICS_RELEASE_CONTRACT_MISSING`;
- `VX_EXTERNAL_IMPORT_DIAGNOSTICS_PHASE12_TEST_FAILURE`.

## Phase 13 boundary

Phase 12 does **not** consolidate SSR, External Island lifecycle, hydration authority, lazy hydration, server-only islands, Router ownership, or Render Fabric integration. Those remain Phase 13 work. The diagnostic hint channel is presentation metadata only and grants no runtime capability.

## Release gate

Phase 12 is accepted only when the repository proves all of the following:

1. compiler source ownership remains free of concrete React/Vue/Svelte tables;
2. the official CLI owns the concrete diagnostic hint catalog;
3. `vx dev` and `vx build` propagate hints through Core and bundler/dev-server boundaries;
4. Pure VX diagnostics identify the required integration when the official catalog knows it;
5. cross-integration imports identify both required and active integrations;
6. corrections never recommend mixed framework installation;
7. contradictory hint ownership fails closed;
8. unknown extensions are not guessed;
9. Phase 13 lifecycle work is not claimed;
10. tests, `docs/`, `apps/docs`, diagnostics, examples, and release evidence agree.
