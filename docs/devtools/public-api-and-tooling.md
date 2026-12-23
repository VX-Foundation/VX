# Public DevTools API and tooling integration

Normal VX applications receive DevTools automatically through `vx dev`. The public APIs in `@vx-foundation/devtools` exist for framework integration, advanced tooling, tests, and future consumers of the same protocol.

## Protocol types

Important exported types include:

```text
DevtoolsCategory
DevtoolsEntityCategory
DevtoolsEntity
DevtoolsMetric
DevtoolsEvent
DevtoolsSnapshot
DevtoolsSourcePoint
DevtoolsSourceLocation
DevtoolsViewSource
DevtoolsComponentManifest
DevtoolsRouteManifest
DevtoolsApplicationManifest
DevtoolsTransport
PWAInspectorSnapshot
PWAInspectorResource
PWAInspectorCacheGroup
```

The current snapshot/application-manifest protocol version is `1`.

## Bridge

Public bridge APIs include:

```ts
createDevtoolsBridge(applicationId, transport?)
installGlobalDevtoolsBridge(bridge, target?)
getGlobalDevtoolsBridge(target?)
VX_DEVTOOLS_SYMBOL
```

A `DevtoolsBridge` exposes `emit`, `register`, `update`, `measure`, `snapshot`, and `subscribe`.

## Store

`DevtoolsStore` accepts an application ID and optional timeline limit. It exposes:

```text
apply(event)
snapshot()
clear()
```

The store rejects an empty application ID and ignores stale/out-of-order sequence numbers.

## Transport

`createWindowTransport(channel?)` implements the public `DevtoolsTransport` contract for same-window `postMessage` delivery.

Custom transports can implement:

```ts
interface DevtoolsTransport {
  send(event: DevtoolsEvent): void
  subscribe(listener: (event: DevtoolsEvent) => void): () => void
}
```

Transport implementations must preserve the observational model and should apply appropriate trust boundaries for their execution environment.

## Inspector helpers

The package exports browser inspection helpers:

```text
sourceIndex
inspectDOM
inspectSEO
inspectHydration
currentRoute
auditAccessibility
matchedCSSRules
resolvedVisualTokens
componentInclusionReasons
latestMetric
```

These functions expose the same primitives used by the integrated panel and can support alternative tooling surfaces without parsing private overlay DOM.

## Overlay

`mountDevtoolsOverlay(options)` returns a `DevtoolsOverlay` with `open`, `close`, `toggle`, `refresh`, and `dispose`.

`DevtoolsOverlayOptions` requires a bridge and can override the manifest endpoint/root and initial open state.

Applications should not normally call this themselves; `vx dev` owns the browser integration.

## Render Fabric inspector

The public Render Fabric types are `RenderFabricInspectorSnapshotPayload`, `RenderFabricInspectorConnectionOptions`, and `RenderFabricInspectorConnection`.

`connectRenderFabricInspector(bridge, options?)` returns a `RenderFabricInspectorConnection` with:

```text
refresh()
dispose()
```

`RenderFabricInspectorConnectionOptions` includes endpoint, poll interval, and injectable fetch implementation for testing/non-browser integrations.

## PWA inspector

The public PWA tooling surface is also exported through `@vx-foundation/devtools/pwa`:

```text
connectPWAInspector
collectPWAInspectorSnapshot
PWAInspectorConnection
PWAInspectorConnectionOptions
PWAInspectorSnapshot
PWAInspectorResource
PWAInspectorCacheGroup
PWAInspectorDiagnostic
```

`connectPWAInspector(bridge, options?)` publishes bounded `pwa` snapshot events. `collectPWAInspectorSnapshot()` performs a single observation without installing the panel. Neither API registers/updates a worker, writes caches, requests Notifications permission, or changes Push/Background state.

## Runtime bridge helpers

`@vx-foundation/runtime/devtools` is the runtime-facing bridge surface used to publish observations without making the runtime depend on the DevTools UI being present.

The long-term tooling model is intentionally reusable:

```text
VX DevTools protocol
       │
       ├── browser integrated DevTools
       ├── tests/tooling consumers
       └── future editor/IDE consumers
```

A future IDE consumer should consume public protocol/source metadata rather than scraping the browser overlay.
