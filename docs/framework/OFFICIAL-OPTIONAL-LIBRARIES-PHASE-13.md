# Official Optional Libraries — Phase 13 SSR, External Islands, and hydration contract

## Fidelity note

This document describes the repository **after Phase 13**. React, Vue, and Svelte are already Official Optional Libraries; compiler and bundler autodetection are already removed; dependency isolation, project creation, and import diagnostics are already governed by Phases 10–12. Phase 13 consolidates **who owns SSR and lifecycle**. It does not implement the dedicated External Framework DevTools inspector reserved for Phase 14.

## Architectural invariant

External Islands remain a VX technology.

The invariant is:

```text
VX Router
   ↓
VX ServerRenderContext
   ↓
VX External Island boundary
   ├── serialization
   ├── island id
   ├── client strategy
   ├── scheduling
   ├── host ownership
   ├── hydration state
   └── teardown
        ↓
Official Optional Library
   ├── framework server render
   ├── framework hydrate/mount
   ├── framework-local update
   └── framework-local unmount
```

The optional library never becomes the application router, server runtime, Render Fabric owner, or global lifecycle owner.

## Common boundary version

`@vx-foundation/interop/external` now exposes `EXTERNAL_ISLAND_BOUNDARY_VERSION = 1` and a common two-mode lifecycle:

```text
mount
hydrate
```

VX selects the mode. An integration does not choose whether an island should hydrate.

`mount` is used for client-created External Islands. `hydrate` is used only for a server-rendered host that VX marked as SSR output.

Before an external runtime activates, `assertExternalIslandHost()` validates that the host belongs to the expected adapter and module. Hydration additionally requires the VX SSR marker.

## Server-side rendering

Phase 13 makes server rendering of External components real.

The bundler produces a target-specific virtual wrapper. On the server the wrapper uses the standardized optional-library entrypoint:

```text
<adapter-id>/server
        ↓
renderExternal(Component, props)
        ↓
HTML string
```

The optional library receives only the external component and its serialized props. It returns **inner HTML only**.

The wrapper rejects non-string results with `VX_EXTERNAL_SSR_RESULT_INVALID`.

The optional library does not receive `ServerRenderContext`, Router state, route ownership, island ids, or scheduling controls.

## VX server ownership

The compiler delegates the component's inner SSR to the external server wrapper, then returns control to VX.

VX creates the host with ownership metadata:

```text
data-vx-external-framework
 data-vx-external-module
 data-vx-external-ssr="true"
```

and calls `renderExternalIsland()` in `@vx-foundation/runtime/server`.

`renderExternalIsland()` owns:

1. validation of serializable props;
2. normalization of the client strategy;
3. the decision whether a client island exists;
4. island registration in `ServerRenderContext`;
5. island range markers used by the browser runtime.

This keeps External Islands subordinate to the same request-scoped render context as native VX islands.

## Server-only External components

The strategy:

```text
client: "none"
```

still performs framework SSR, but `renderExternalIsland()` does not register client hydration state and does not emit a hydratable island range.

The result is:

```text
framework SSR
+
VX-owned host
+
zero client activation
```

This is not a separate framework server lifecycle. It is a VX server-only External boundary.

## Hydration preserves SSR DOM

Before Phase 13, the external hydration path cleared the VX host and mounted with `hydrate: false`. That behavior defeated actual framework hydration.

Phase 13 changes the contract:

```text
SSR host already contains framework HTML
        ↓
VX finds the island range
        ↓
VX validates host ownership
        ↓
VX preserves existing host children
        ↓
optional library receives hydrate: true
        ↓
framework-native hydration
```

The browser runtime no longer calls `replaceChildren()` in the SSR hydration path.

## Native hydration per official integration

All three integrations expose the same common client/server shape while keeping their implementation details local.

### React

`@vx-foundation/react/client` uses `hydrateRoot()` when VX activates a server-rendered boundary.

### Vue

`@vx-foundation/vue/client` uses the SSR application path and mounts with hydration enabled.

### Svelte

`@vx-foundation/svelte/client` uses Svelte's `hydrate()` path for a server-rendered boundary.

The common entrypoints are:

```text
/client
  createExternalIsland
  mountExternal

/server
  renderExternal
```

Framework-specific compatibility exports remain available inside their own optional packages, but the VX boundary does not depend on those concrete names.

## Adapter hydration plan

Each official adapter's `hydration` capability now points to the standardized direct lifecycle export:

```text
runtimeModule: <adapter-id>/client
mountExport: mountExternal
hydrateExport: mountExternal
```

VX still decides the mode and passes the corresponding boundary option. The adapter plan describes how to enter the optional-library runtime; it does not grant lifecycle authority.

## Client scheduling remains VX-owned

Strategies remain:

```text
load
lazy
idle
visible
interaction
none
```

For a hydratable SSR island, VX schedules activation according to the strategy. The optional library does not create `IntersectionObserver`, idle scheduling, interaction replay, route subscriptions, or global navigation hooks on behalf of VX.

For `interaction`, VX continues to capture the triggering event and replays it after activation.

## Update and disposal

After activation, the optional library owns framework-local updates and unmounting below its host. VX retains the controller and calls the returned instance during application lifecycle operations.

The ownership split is:

```text
VX
  schedule
  activate
  update boundary props
  dispose boundary

optional library
  apply props to framework instance
  destroy framework instance
```

This prevents React, Vue, or Svelte from becoming a second global application runtime.

## Serialization boundary

Props crossing from VX into an External Island continue to pass `assertExternalSerializable()`.

Functions, DOM objects, class instances, cycles, `bigint`, symbols, undefined fields, and non-finite numbers remain rejected by the common boundary. Event callbacks use the separate VX event bridge instead of being serialized into props.

Server and browser execution therefore use the same governed data boundary.

## Router and Render Fabric sovereignty

Phase 13 does not delegate Router or Render Fabric ownership to an external framework.

Official integrations are forbidden by the Phase 13 gate from importing VX global lifecycle packages such as Router, Runtime, Server, Core, or Bundler in their adapter/client/server lifecycle modules.

The direction is always:

```text
VX architecture
    ↓ explicit External boundary
optional framework runtime
```

never:

```text
optional framework
    ↓
controls VX Router / Render Fabric / application lifecycle
```

## Diagnostics

Phase 13 governs:

- `VX_EXTERNAL_ISLAND_HOST_MISMATCH` — the DOM host does not belong to the adapter/module being activated;
- `VX_EXTERNAL_HYDRATION_BOUNDARY_INVALID` — hydration was requested for a host not marked as VX server-rendered External output;
- `VX_EXTERNAL_SSR_RESULT_INVALID` — an optional-library server renderer returned something other than an HTML string;
- `VX_EXTERNAL_LIFECYCLE_RELEASE_CONTRACT_MISSING` — Phase 13 release evidence is incomplete;
- `VX_EXTERNAL_LIFECYCLE_PHASE13_TEST_FAILURE` — the Phase 13 behavior suite failed.

## DevTools boundary

Phase 13 emits common lifecycle state through the existing runtime telemetry, including a `hydrated` external-island status and hydration timing.

It intentionally does **not** build the dedicated `External Framework` inspector. Adapter version, aggregate island counts, hydrated/lazy/server-only classification, hydration cost presentation, and adapter diagnostic timeline remain Phase 14.

## Release gate

Phase 13 is accepted only when the repository proves all of the following:

1. External SSR uses a generic optional-library `/server` entrypoint;
2. optional-library server rendering returns inner HTML only;
3. VX owns host creation, island registration, strategy, serialization, and scheduling;
4. `client: "none"` remains SSR-only and is never registered for client hydration;
5. SSR hydration preserves server DOM instead of remounting it;
6. React executes its native hydration path;
7. Vue executes its native hydration path;
8. Svelte executes its native hydration path;
9. host ownership is validated before mount/hydrate;
10. all official integrations expose the same common client/server lifecycle entrypoints;
11. optional integration lifecycle modules do not import VX global lifecycle owners;
12. Phase 14 DevTools work is not claimed;
13. tests, `docs/`, `apps/docs`, examples, diagnostics, and release evidence agree.
