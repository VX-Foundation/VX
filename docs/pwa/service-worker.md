# Service Worker

VX owns Service Worker code generation as a typed framework boundary. This chapter combines ownership, registration and the install/activate/fetch/message lifecycle.

## Ownership

P2 introduced Service Worker ownership as a typed, framework-mediated execution boundary; P3, P4, and P5 extend that descriptor with bounded precache, runtime-cache, and offline-navigation policy data. It does **not** expose arbitrary Service Worker source injection to integrations.

### Ownership model

```text
@vx-foundation/pwa
        │
        │ registerServiceWorker(descriptor)
        ▼
VX Plugin Host
        │
        │ validates explicit `service-worker` capability
        ▼
ServiceWorkerDescriptor
        │
        ▼
VX Bundler
        ├── validates P5 fallback against the final Router graph
        ├── generates client/vx-service-worker.js
        ├── generates framework-owned P3/P4/P5 manifests
        └── injects production-only registration code
```

The PWA integration describes intent. The VX bundler owns executable worker code and Router-aware offline output.

### Descriptor contract

The public descriptor is intentionally narrow:

```ts
interface ServiceWorkerDescriptor {
  src: string;
  scope: string;
  type: 'classic';
  updateViaCache: 'none' | 'imports' | 'all';
  revision: string;
  precache?: ServiceWorkerPrecacheDescriptor;
  runtimeCache?: ServiceWorkerRuntimeCacheDescriptor;
  offline?: ServiceWorkerOfflineDescriptor;
}
```

`ServiceWorkerOfflineDescriptor` contains only the exact fallback, `network-first` timeout, and bounded optional document-cache policy. It cannot contain arbitrary navigation handlers or mutation replay callbacks.

VX accepts exactly one application-owned Service Worker and fixes its public URL to:

```text
/vx-service-worker.js
```

The Plugin Host rejects conflicting registrations with `VX_PLUGIN_SERVICE_WORKER_CONFLICT`.

### Scope rules

The worker scope defaults to the Web App Manifest scope.

A custom scope must:

- be a safe root-relative path;
- end in `/`;
- not be broader than the resolved manifest scope;
- contain the resolved application `startUrl`;
- contain the configured P5 offline fallback route.

Violations fail closed, including `VX_PWA_SERVICE_WORKER_SCOPE_TOO_BROAD`, `VX_PWA_SERVICE_WORKER_START_URL_OUTSIDE_SCOPE`, and `VX_PWA_OFFLINE_FALLBACK_OUTSIDE_SCOPE`.

### Framework-generated artifacts

For a browser production build with the corresponding phases enabled, VX owns:

```text
client/vx-service-worker.js
client/vx.service-worker.json
client/vx.precache.json          P3
client/vx.runtime-cache.json     P4
client/vx.offline.json           P5
```

`vx.service-worker.json` records the validated descriptor, generated-script SHA-256 fingerprint, effective revisions, and lifecycle evidence. The P5 offline manifest additionally records the exact Router fallback identity and safety contract.

### Production registration

VX injects registration only into the production browser entry. Registration waits until the window `load` event and requires Service Worker support plus a secure context.

The runtime surfaces non-UI observation events:

```text
vx:pwa:unsupported
vx:pwa:registered
vx:pwa:registration-error
vx:pwa:update-ready
vx:pwa:navigation-state
vx:pwa:network-state
```

`vx:pwa:navigation-state` reports P5 navigation ownership as `network`, `cached`, or `fallback`. `vx:pwa:network-state` reports browser online/offline changes. These events are observability primitives, not the final P6 update UX.

### No Service Worker during `vx dev`

`vx dev` deliberately does not register the production worker. Persistent Cache Storage can outlive a development refresh and mask HMR behavior. Development reports `VX_PWA_DEV_SERVICE_WORKER_DISABLED` instead.

## Lifecycle

P9 preserves the P2–P8 lifecycle and adds capability-gated background event listeners only when the corresponding declarative background capability is enabled.

### Lifecycle summary

With P3/P4 enabled and P5 configured:

```text
install     verified P3 precache + verified public offline fallback
activate    register current P6 revision; no clients.claim()
fetch       P5 navigation → P3 exact precache → P4 runtime policy → untouched network
message     status + revision-gated activation + client revision probes + cleanup requests + navigation observability
```

P3, P4, and P5 are independently configurable once Service Worker ownership is active.

### Install

P3 precache remains fail-closed: build-known resources are fetched and verified against full SHA-256 revisions.

When P5 is active, install also fetches the exact offline fallback using:

```text
GET
same origin
credentials: omit
cache: reload
redirect: error
Accept: text/html
```

The fallback must return a successful non-redirect HTML response that does not declare private/no-store/no-cache/must-revalidate/proxy-revalidate semantics or `Vary: *`. If it is unsafe or unavailable, installation rejects rather than activating a worker with a missing fallback.

P4 runtime caches and P5 visited-document caches are not prefilled during install.

The worker does not call `skipWaiting()` automatically.

### Activate

Activation registers the current effective revision and exact framework cache names in a scope-specific P6 registry. It still does not call `clients.claim()`.

P6 cleanup happens only after in-scope clients respond to revision probes. Unknown, legacy, timed-out, or old-revision clients defer cleanup. Only stale cache names recorded by the same scope registry may be removed.

### Fetch precedence

```text
request
  ↓
P5 eligible navigation? ── yes → network-first navigation contract
  │
  no
  ↓
exact P3 precache URL? ── yes → current precache
  │
  no
  ↓
eligible P4 subresource + configured rule? ── yes → P4 strategy
  │
  no
  ↓
browser/network owns request
```

P5 handles only same-origin `GET` requests whose mode is `navigate`, excluding `Authorization` and `Range` requests. It does not replay mutations or own generic API/fetch traffic.

### P5 network-first navigation

For an eligible navigation:

1. VX starts the normal network request;
2. if it succeeds first, the response is returned and navigation state is `network`;
3. when optional document persistence is enabled, a clone may be stored only if it is a safe HTML response with explicit public cache authorization and exact query-free URL;
4. on network failure/timeout, VX checks an unexpired exact cached document;
5. if no eligible document exists, VX returns the installed offline fallback;
6. if the fallback is unexpectedly missing, VX returns a plain `503 Offline` response.

### Message/observation protocol

The worker status exposes effective revisions including `offlineRevision` when P5 is active.

P5 also posts structured navigation state:

```text
{ vxPwa: 1, type: "navigation-state", state: "network" | "cached" | "fallback", pathname, revision }
```

The registration bridge maps that to `vx:pwa:navigation-state` and reports browser connectivity through `vx:pwa:network-state`.

Update activation remains revision-gated:

```text
type: "activate-update"
revision: <exact effective worker revision>
```

Only an exact match may call `self.skipWaiting()`.

### Update policy

`registration.waiting` and `updatefound` feed the P6 policy. `prompt` emits `vx:pwa:update-ready`; `on-reload` activates on a non-BFCache `pagehide`; `automatic-safe` may activate immediately without claiming clients; `manual` waits for explicit client API/events. All activation remains revision-gated and cleanup is a separate multi-tab proof.


### P8 event lifecycle

P8 adds event listeners only for capabilities enabled in the declarative descriptor. Push adds `push` and `pushsubscriptionchange`; Notifications adds `notificationclick` and `notificationclose`. The bundler generates these listeners and records them in `vx.service-worker.json`. No project/plugin JavaScript is concatenated into the worker.

The `push` listener does not contact a provider or application backend. It receives browser-delivered data, bounds raw text before forwarding it to open clients, and—only when Notifications is also enabled—may present a strict `vx.pwa.push-notification` envelope.


### P9 background event lifecycle

P9 adds no unconditional worker listener. The bundler emits `sync` only when `background.sync` is configured and emits `periodicsync` only when `background.periodicSync` is configured. Both handlers accept only VX-owned, versioned task tags.

```text
application chooses task
  ↓
active VX worker confirms capability configured
  ↓
browser API feature-detected
  ├─ available → native register(tag)
  └─ unavailable / registration failure → one foreground POST fallback
```

A background event decodes only the bounded task ID and root-relative same-origin endpoint. The worker sends one `POST` with same-origin credentials, `cache: no-store`, and `redirect: error`. Success/failure may be reported to open windows through a `background-result` message. No arbitrary callback source or business payload is embedded into the Service Worker.

For Periodic Background Sync, `minIntervalMs` is forwarded to the native registration contract when available; VX does not implement a timer loop, synthetic scheduler, repeated foreground polling, or any guarantee that the browser will execute the task periodically. The required `foreground` fallback is a single immediate attempt when native registration cannot be used.


### P10 security/storage lifecycle

Before production registration and explicit update checks, the generated browser bootstrap verifies the framework descriptor and SHA-256 worker bytes with no-store/same-origin/redirect-error fetches. After registration, exact scope and worker script URL ownership are checked.

Install validates precache bytes; activate registers the current scope/storage revision; fetch paths use P10 normalized keys and persistence eligibility; `message` additionally accepts exact-revision `purge-storage`. The worker never calls `clients.claim()` automatically. Persisted data failing digest/schema verification is deleted rather than served.
