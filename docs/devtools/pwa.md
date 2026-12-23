# PWA inspection and cache provenance

The `PWA` section of VX DevTools observes the framework-owned Progressive Web App runtime without changing it. It combines Service Worker ownership, manifest metadata, cache/storage accounting, capability state, P10 security diagnostics, and per-resource cache provenance behind the same DevTools protocol used by the rest of VX.

## What the panel shows

The PWA overview reports the live state available for the inspected origin:

```text
Service Worker
Status          activated
Version         934ad1…
Scope           /

Manifest
✓ valid
✓ installable metadata

Precache
42 resources
3.8 MB

Runtime cache
Images          29
Pages            6
Fonts            3

Network
online

Update
current

Storage
4.2 MB

Push
not configured
```

The values are observations, not promises. If `vx dev` is running without an active Service Worker, the panel says that the worker is not registered instead of registering one just to populate DevTools. Build/preview and installed-PWA environments expose the live worker when one exists.

## PWA protocol channel

`DevtoolsCategory` includes the timeline-only `pwa` category. `DevtoolsSnapshot.pwa` retains bounded PWA snapshot events and does not turn Service Worker/cache records into normal mutable DevTools entities.

`connectPWAInspector(bridge, options?)` publishes a `pwa` snapshot through the bridge. It polls every **2000 ms** by default; values are clamped to **500–30000 ms**, and `intervalMs: 0` disables automatic polling while retaining `refresh()`.

The public surface also names the observation contracts `PWAInspectorSnapshot`, `PWAInspectorResource`, `PWAInspectorCacheGroup`, and `PWAInspectorDiagnostic`, plus `PWAInspectorConnection`/`PWAInspectorConnectionOptions`.

The connection listens for `online`, `offline`, Service Worker `controllerchange`, and framework-worker messages so the panel can refresh when the browser state changes. The connection remains observational and its `dispose()` method removes those listeners/timers.

## Browser-side sources

`collectPWAInspectorSnapshot()` reads only bounded same-origin metadata:

- `/vx.service-worker.json`;
- `/vx.pwa-security.json`;
- the page's declared Web App Manifest;
- the existing Service Worker registration;
- `navigator.storage.estimate()` when available;
- Push subscription presence, never the endpoint or keys;
- Notifications permission state, without calling `Notification.requestPermission()`;
- the framework worker's read-only `devtools-inspect` response.

The manifest field named `installableMetadata` is a VX metadata check for the required manifest shape used by the PWA package. It is **not** a claim that every browser currently considers the application installable or exposes a programmatic install prompt.

## Read-only Service Worker inspection

The generated worker recognizes the message:

```text
vxPwa: 1
type: devtools-inspect
```

The request uses a `MessageChannel` and is accepted only from a same-origin window whose pathname is inside the active VX Service Worker scope. The response contains metadata only: current revision/configuration revision/scope, update strategy, precache totals, runtime/offline cache groups, managed byte counts, enabled capability flags, bounded resource provenance, and bounded P10 diagnostics.

Opening DevTools must not create or mutate cache state. The worker calls `caches.keys()` first and opens only managed cache names that already exist. The inspector never invokes cache `put`, `delete`, purge, update, install, subscribe/unsubscribe, permission requests, background registration, or application mutations.

## Why cached?

The resource selector is backed by the **real metadata sidecars and build manifests** that created the cache entry. It does not infer a reason from the file extension or from the current route alone.

A cached document can therefore explain:

```text
Resource
/products

Cached because
PWA navigation policy → network-first

Revision
934ad1…

Last update
2026-08-14T18:30:00.000Z

Source
VX Router route /products
```

The resource record can also expose cache kind, strategy, bytes, stale state, invalidation time, and bounded Render Fabric tags when those facts are present in the managed metadata.

Current provenance shapes are:

| Cache | Reason/source basis |
|---|---|
| Precache | asset-graph entry and critical precache policy |
| Runtime | exact runtime rule resource + strategy |
| Page | VX Router navigation policy + route pathname |
| Offline fallback | configured fallback route installed by the PWA worker |

For runtime resources, a reason such as `runtime cache policy → cache-first` comes from the actual configured rule. For documents, `PWA navigation policy → network-first` comes from the active offline/navigation descriptor.

## Runtime cache accounting

The worker groups managed runtime records into resource classes such as:

```text
Images
Fonts
Styles
Scripts
Media
Pages
```

A group can expose actual entries/bytes plus configured `maxEntries`, `maxBytes`, TTL, and strategy. Missing caches remain zero-entry groups when a policy exists; inspecting that state does not create the cache.

`Storage` separates framework-managed cache bytes from the browser's optional origin-wide usage/quota estimate. `managedBytes` describes inspected VX cache entries; `originUsageBytes` can include IndexedDB, other Cache Storage, and other origin data that VX does not own.

## Service Worker and update state

The panel distinguishes:

```text
activated
waiting
installing
not-registered
unsupported
```

It also exposes current/waiting/updating/unavailable update state. When P10 artifacts are available, the UI displays the short effective revision, scope, configuration revision, and script fingerprint so the developer can correlate a cache entry with the worker generation that owns it.

The inspector does not call `registration.update()`. Update state is observed only.

## Manifest state

The manifest card distinguishes:

- configured/unconfigured;
- fetch/JSON validity;
- VX installable metadata completeness;
- application name when present;
- icon count.

This remains separate from the P7 `installable` runtime capability. DevTools does not trigger installation and does not request any permission.

## Push, Notifications, and Background

PWA DevTools intentionally minimizes sensitive capability data:

- Push reports `configured` plus `active`, `none`, or `unknown` subscription presence;
- it never reports a Push endpoint, `p256dh`, `auth`, VAPID private material, or message payload;
- Notifications reports configured state and the current permission without requesting it;
- Background reports whether Sync and Periodic Sync are configured, without registering tasks.

A display such as `Push — not configured` therefore means the P8 capability is disabled for the inspected worker; it is not a request to enable Push.

## P10 diagnostics

The worker keeps a bounded sanitized log of recent P10 diagnostics for inspection. Records can include code, severity, timestamp, pathname/resource, and a bounded reason. Examples include:

```text
VX_PWA_PRIVATE_RESPONSE_CACHE_DENIED
VX_PWA_VARY_CACHE_DENIED
VX_PWA_PERSISTED_DATA_INTEGRITY_FAILED
```

No response body, cookie, `Authorization` value, Push key, or private cached payload is copied into the DevTools response.

## Browser DevTools extension

The VX browser DevTools panel includes the same `pwa` category. When the development bridge is unavailable, the extension can probe the currently inspected page directly and request the same read-only worker metadata. This lets the PWA section remain useful in build/preview or an installed application, where the `vx dev` overlay may intentionally not own a worker.

The extension does not bypass browser origin/security boundaries and does not mutate the page's PWA state.

## Production/tooling boundary

The integrated floating overlay remains development-only: `Vite command = serve` dynamically imports `@vx-foundation/devtools`; `Vite command = build` does not inject that UI. The Service Worker `devtools-inspect` message is a **read-only metadata surface**, not a development mutation backdoor. It is deliberately bounded and excludes private response content and credentials.

Applications must remain correct whether the PWA inspector is connected, disconnected, unsupported, or never opened.
