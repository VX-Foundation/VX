# External Framework inspection

The **External Framework** tab observes Official Optional Library integrations through the common VX protocol. It does not import React, Vue, Svelte, or any other adapter implementation to inspect it.

## What the panel shows

For Pure VX, `Integration` is `None`.

For an integrated application, the panel shows the opaque adapter id, integration package version, adapter ABI version, owned extensions, External Island counts, hydration cost, and external diagnostics.

Island states are normalized by VX as `server-only`, `lazy`, `scheduled`, `hydrated`, `mounted`, `error`, or `disposed`.

## Data sources

The panel combines three read-only sources:

1. `/_vx/devtools/manifest` for validated optional-library metadata;
2. the runtime `external-framework` event stream for boundary lifecycle and timing;
3. structured diagnostics from the compiler/build/runtime DevTools channels.

Inspecting metadata does not execute the adapter entrypoint.

## Hydration cost

Hydration timing is measured at the VX External Island boundary. The panel reports samples, total, average, and maximum duration. These values describe VX-observed boundary activation and are not a framework-internal profiler.

## Ownership

VX continues to own routing, scheduling, serialization, hydration strategy, and teardown. The optional library only renders or hydrates below the External Island host. DevTools observes that boundary rather than taking control of it.
