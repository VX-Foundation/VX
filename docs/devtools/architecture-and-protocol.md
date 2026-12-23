# DevTools architecture and protocol

VX DevTools uses one observational protocol across the floating indicator, visual panel, runtime instrumentation, HMR, Router observations, and server-side Render Fabric snapshots.

## Event categories

`DevtoolsCategory` currently contains:

```text
component
state
derive
effect
query
action
cache
route
hydration
island
boundary
seo
visual
accessibility
source
bundle
diagnostic
build
performance
memory
hmr
server-payload
render-fabric
pwa
```

Entity categories exclude timeline-only channels such as performance, memory, HMR, server payloads, Render Fabric, diagnostics, and build events.

## Event contract

Every `DevtoolsEvent` contains:

```text
sequence
 timestamp
 category
 type
 optional id
 optional payload
```

The event `type` is one of:

```text
register
update
remove
measure
error
snapshot
```

Sequence numbers provide ordered observation within a bridge. `DevtoolsStore` ignores events whose sequence is not newer than the last applied sequence.

## Bridge

`createDevtoolsBridge(applicationId, transport?)` owns:

- event sequencing;
- payload sanitization;
- entity registration/removal;
- entity updates;
- metric publication;
- snapshots;
- local subscribers;
- optional transport publication.

`installGlobalDevtoolsBridge()` exposes a compatible bridge through the well-known `VX_DEVTOOLS_SYMBOL`. `getGlobalDevtoolsBridge()` reads that bridge without making runtime execution depend on its presence.

## Snapshot

`DevtoolsSnapshot` is protocol version `1` and contains:

- current entities;
- performance/memory metrics;
- HMR timeline;
- diagnostics timeline;
- build timeline;
- server-payload observations;
- Render Fabric observations;
- PWA snapshot observations.

The default `DevtoolsStore` retains at most 2000 timeline entries per retained timeline/metric collection unless a different limit is supplied to its constructor.

## Development application manifest

The development server exposes:

```text
/_vx/devtools/manifest
```

The manifest is version `1` and contains project-relative component and route information.

Component records include:

- component ID/name/file/kind;
- interactive flag;
- development source and CSS byte counts;
- component dependencies;
- declared query names/tags;
- optional fragment-cache policy;
- source IDs and `.vx` source locations.

Route records include:

- route path/name;
- page and inherited layouts;
- loading/error/not-found boundaries;
- rendering, hydration, streaming, preload, and generation policies;
- cache strategy/scope/tags/vary when present;
- queries/actions;
- route metadata.

The endpoint uses same-origin development access and `no-store` behavior. It is not a general filesystem API.

## Render Fabric channel

Render Fabric remains server-owned and exposes a separate bounded development endpoint. `connectRenderFabricInspector()` defaults to:

```text
/_vx/devtools/render-fabric
```

It polls every 1000 ms by default. Values are clamped to 250–30000 ms; `intervalMs: 0` disables automatic polling and leaves manual `refresh()` available.

A `404` or `403` disables further polling quietly. Valid snapshots are emitted into the bridge as `render-fabric` snapshot events.

## PWA channel

`connectPWAInspector()` observes the browser and framework-owned Service Worker and emits `pwa` snapshot events. It polls every 2000 ms by default, clamps explicit intervals to 500–30000 ms, and permits `intervalMs: 0` for manual-only refresh. The worker side recognizes only the read-only `devtools-inspect` query and returns bounded cache/provenance/security metadata. See [PWA inspection and cache provenance](./pwa.md).

## Window transport

`createWindowTransport(channel = 'vx-devtools')` is a public same-window transport primitive. It sends protocol envelopes with `window.postMessage()` targeted at `window.location.origin` and accepts messages only from the same `window` object with the expected channel.

It is a tooling primitive, not an authorization boundary for arbitrary cross-origin messaging.

## Observational rule

Instrumentation may publish information to DevTools, but application correctness cannot rely on:

- bridge installation;
- overlay installation;
- manifest fetch success;
- Render Fabric inspector availability;
- PWA inspector or Service Worker availability;
- DevTools subscribers.

This keeps `vx build` and environments without browser tooling behaviorally independent from the inspector.
