# Official Optional Libraries — Phase 14 External Framework DevTools

## Fidelity note

This document describes the repository **after Phase 14**. React, Vue, and Svelte are already Official Optional Libraries; compiler and bundler autodetection are removed; dependency isolation, project creation, import diagnostics, SSR, External Islands, and hydration ownership are already governed by Phases 10–13. Phase 14 adds the dedicated **External Framework** DevTools inspector. It does not implement the capability sandbox and trust hardening reserved for Phase 15.

## DevTools invariant

The DevTools implementation remains framework-neutral.

It observes only common VX contracts:

```text
validated optional-library metadata
            +
VX External Island lifecycle events
            +
VX diagnostics
            +
VX hydration state
            ↓
External Framework inspector
```

The inspector never imports or interrogates framework-specific runtime internals.

## Pure VX

A Pure VX application displays:

```text
External Framework
Integration       None
Islands           0
Hydration cost    0 ms
```

The inspector does not attempt to discover a framework from source extensions and does not load an adapter merely to populate the panel.

## Active integration

When one Official Optional Library of kind `external-framework` is installed, the development manifest exposes only validated metadata:

```text
mode
adapterId
integrationVersion
adapterAbiVersion
extensions
```

For example, the UI may display the opaque adapter id and its VX integration package version. The manifest is produced from Phase 2/3 metadata and does **not** execute the adapter entrypoint.

## Runtime lifecycle timeline

The runtime emits a dedicated common `external-framework` DevTools event stream. Events describe the VX-owned boundary using opaque adapter ids and module ids.

The inspector recognizes these states:

```text
server-only
lazy
scheduled
hydrated
mounted
error
disposed
```

The state vocabulary belongs to VX. It is not a mirror of any external framework's internal component lifecycle.

## Server-only islands

A server-rendered external host that is not registered for client hydration is shown as `server-only`.

The inspector derives this from VX SSR ownership markers plus the common hydration state. It does not ask the optional library whether the component is server-only.

## Lazy and deferred islands

Strategies such as `lazy`, `idle`, `visible`, and `interaction` appear as deferred/lazy until VX activates the island.

The scheduling decision remains owned by VX, exactly as established in Phase 13.

## Hydrated and mounted islands

A server-rendered boundary that successfully enters the adapter hydration path is shown as `hydrated`.

A client-created External Island is shown as `mounted` after activation.

These states are emitted by the common runtime boundary, not by framework-specific DevTools hooks.

## Hydration cost

The inspector aggregates activation duration reported by the common VX lifecycle stream:

```text
samples
totalMs
averageMs
maxMs
```

This is boundary activation cost measured by VX. It is not a framework profiler and does not claim to represent all work performed internally by an external renderer.

## Diagnostics

The panel combines:

- compiler/build diagnostics explicitly scoped as `external-framework`;
- common diagnostics whose codes begin with `VX_EXTERNAL_`;
- runtime External Island activation errors carrying an opaque `adapterId` when available.

The runtime records `VX_EXTERNAL_ISLAND_ACTIVATION_FAILED` when a boundary-local mount or hydration operation fails.

Diagnostics are redacted by the existing DevTools bridge/store rules before presentation.

## Development manifest

`/_vx/devtools/manifest` now includes an optional `externalFramework` record.

Pure VX returns:

```json
{"mode":"none"}
```

An integrated application returns metadata equivalent to:

```json
{
  "mode": "active",
  "adapterId": "@vx-foundation/example-adapter",
  "integrationVersion": "0.2.0",
  "adapterAbiVersion": 1,
  "extensions": [".example"]
}
```

The example identity is intentionally generic: the DevTools protocol treats the id as opaque.

## External Framework tab

The integrated overlay now includes:

```text
External Framework
```

The panel displays:

- integration (`None` or the opaque active adapter id);
- VX integration package version;
- adapter ABI version;
- owned extensions;
- total External Islands;
- hydrated count;
- lazy/deferred count;
- server-only count;
- mounted count;
- hydration total/average/max cost;
- boundary errors;
- adapter/common diagnostics.

The Overview tab also shows the active External Framework state.

## Neutrality gate

Phase 14 explicitly forbids the DevTools implementation from containing a concrete framework taxonomy or importing official framework packages.

The following layers remain generic:

```text
packages/devtools
packages/runtime DevTools telemetry
packages/bundler development manifest
```

Concrete integration names may still exist in their own optional packages and in user-facing CLI/docs selection surfaces established by earlier phases.

## Phase 15 boundary

Phase 14 is observational. It does not grant new adapter capabilities and does not implement the Phase 15 security model for arbitrary filesystem, process, environment, network, or compiler-internal access.

The DevTools inspector consumes only data already exposed through validated metadata and bounded runtime/diagnostic telemetry.

At the Phase 14 cut, capability sandboxing, stronger trust validation, ABI compatibility hardening, and extension ownership security remained Phase 15 work. The current repository now includes Phase 15; see `OFFICIAL-OPTIONAL-LIBRARIES-PHASE-15.md` for the delivered restricted-v1 security contract.

## Diagnostics

Phase 14 governs:

- `VX_EXTERNAL_ISLAND_ACTIVATION_FAILED` — an External Island failed during common mount/hydration activation;
- `VX_EXTERNAL_DEVTOOLS_RELEASE_CONTRACT_MISSING` — required Phase 14 release evidence is incomplete;
- `VX_EXTERNAL_DEVTOOLS_PHASE14_TEST_FAILURE` — the Phase 14 behavior suite failed.

## Release gate

Phase 14 is accepted only when the repository proves all of the following:

1. Pure VX displays `None` without loading an adapter;
2. active integration metadata comes from the validated Official Optional Library state;
3. adapter id remains opaque throughout DevTools;
4. the development manifest exposes integration version and adapter ABI without executing adapter code;
5. External Island lifecycle events use one common protocol;
6. server-only, lazy/deferred, hydrated, mounted, error, and disposed states are representable;
7. hydration cost is aggregated from VX-owned timing;
8. external diagnostics are surfaced through the common diagnostic protocol;
9. DevTools contains no framework-specific imports or branches;
10. the integrated overlay contains an `External Framework` tab;
11. Phase 14 itself does not claim security work; when P15 is present, its separate release contract must prove the hardening;
12. implementation, tests, `docs/`, `apps/docs`, examples, diagnostics, and release evidence agree.
