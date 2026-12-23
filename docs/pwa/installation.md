# Installation

PWA support is optional. Installing `@vx-foundation/pwa` does not activate it automatically. This chapter combines package activation, the versioned foundation contract, and development/build behavior so the setup path and the generated evidence remain in one place.

PWA support is optional. Installing the package does not activate it automatically.

### Install

```bash
npm install @vx-foundation/pwa
```

Equivalent pnpm, Yarn, or Bun installation commands are valid.

### Activate explicitly

```ts
import { defineConfig } from '@vx-foundation/core';
import { pwa, pwaGrant } from '@vx-foundation/pwa/config';

export default defineConfig({
  integrations: [
    pwa({
      name: 'My Application',
      shortName: 'My App',
      icons: 'auto',
      serviceWorker: {
        updateViaCache: 'none'
      },
      precache: {
        strategy: 'critical',
        additionalAssets: ['/brand/logo.png']
      },
      runtimeCache: {
        images: { strategy: 'stale-while-revalidate' },
        fonts: { strategy: 'cache-first' }
      },
      offline: {
        fallback: '/offline',
        documents: true
      }
    })
  ],
  plugins: {
    grants: {
      '@vx-foundation/pwa': pwaGrant()
    }
  }
});
```

`pwa()` creates the typed integration reference and `pwaGrant()` creates the exact security grant.

The exact grant through P9 remains:

```ts
{
  capabilities: ['build', 'emit-file', 'document-metadata', 'service-worker'],
  permissions: ['write-output'],
  outputWrite: [
    'vx.pwa.json',
    'client/manifest.webmanifest'
  ]
}
```

The PWA plugin never receives direct write authority for the worker, its descriptor evidence, `vx.precache.json`, `vx.runtime-cache.json`, or `vx.offline.json` or `vx.updates.json`.

### Service Worker options

```ts
pwa({
  serviceWorker: {
    scope: '/app/',
    updateViaCache: 'none'
  }
})
```

`scope` defaults to the manifest scope and may not be broader than it. `startUrl` and an offline fallback route must remain inside the worker scope.

### Precache options

P3 precache is enabled by default with conservative budgets:

```ts
pwa({
  precache: {
    strategy: 'critical',
    additionalAssets: [],
    maxEntries: 128,
    maxBytes: 20 * 1024 * 1024,
    maxAssetBytes: 4 * 1024 * 1024
  }
})
```

`additionalAssets` accepts exact root-relative same-origin paths only. VX resolves them through the final Asset Manifest and prefers fingerprinted outputs.

Disable only precache with `pwa({ precache: false })`.

### Runtime-cache options

P4 enables conservative image/font rules by default. Styles, scripts, and media remain opt-in.

```ts
pwa({
  runtimeCache: {
    images: {
      strategy: 'stale-while-revalidate',
      maxEntries: 128,
      maxBytes: 64 * 1024 * 1024,
      maxResponseBytes: 8 * 1024 * 1024,
      maxAgeSeconds: 30 * 24 * 60 * 60
    },
    styles: {
      strategy: 'network-first',
      networkTimeoutMs: 2500
    }
  }
})
```

Disable only P4 runtime caching with `pwa({ runtimeCache: false })`. Explicitly enabling runtime cache while `serviceWorker: false` fails with `VX_PWA_RUNTIME_CACHE_REQUIRES_SERVICE_WORKER`.

### Offline / Router options

P5 is deliberately opt-in and requires an exact public VX page route:

```ts
pwa({
  offline: {
    fallback: '/offline'
  }
})
```

The only P5 navigation strategy is `network-first`. The fallback must be a static exact route in the final VX Router graph, must resolve to a page, must not redirect, and must not declare private/partitioned route cache scope.

Visited-document persistence is separately opt-in:

```ts
pwa({
  offline: {
    fallback: '/offline',
    networkTimeoutMs: 4000,
    documents: {
      maxEntries: 24,
      maxBytes: 12 * 1024 * 1024,
      maxDocumentBytes: 2 * 1024 * 1024,
      maxAgeSeconds: 24 * 60 * 60
    }
  }
})
```

`documents: true` selects the same bounded defaults. Omit `documents` or set it to `false` to install only the explicit fallback.

Explicitly enabling P5 while `serviceWorker: false` fails with `VX_PWA_OFFLINE_REQUIRES_SERVICE_WORKER`.

### Disable the worker

```ts
pwa({ serviceWorker: false })
```

This retains Manifest/Icons but disables Service Worker ownership, precache, runtime caching, and offline navigation.

### Disable the integration entirely

```ts
pwa({ enabled: false })
```

This registers no PWA lifecycle hooks or outputs.

### Three explicit decisions remain

1. package availability — install `@vx-foundation/pwa`;
2. application activation — add `pwa(...)`;
3. security authorization — add `pwaGrant()`.

Unknown or unsafe configuration fails closed rather than being silently ignored.

### Update lifecycle

P6 defaults to `updates: { strategy: 'prompt', coordinationTimeoutMs: 1500 }` whenever Service Worker ownership is active. Projects may choose `on-reload`, `automatic-safe`, or `manual`, or set `updates: false`. Update activation always requires the exact SHA-256 worker revision.


### Application-controlled installation UX

P7 does not add another configuration switch and does not render an install banner. The application imports the browser client only where it wants installation UX:

```ts
import { pwa } from '@vx-foundation/pwa/client'
```

In a VX view, the install affordance can be directly controlled by browser capability:

```vx
Button("Install app") {
  disabled: !pwa.installable
  click => pwa.install()
}
```

The `pwa.installable` getter is backed by VX reactive state. It becomes `true` only after the browser has supplied a still-usable `beforeinstallprompt` event. VX calls `preventDefault()` when that event arrives so the package can preserve application-controlled UX, but it never calls the event's `prompt()` method until application code explicitly invokes `pwa.install()`.

`pwa.install()` should be called from a real user interaction such as `click`. Browsers may reject install UI that is invoked outside their user-activation rules; P7 reports that as a structured `failed` result rather than pretending installation occurred.

See `installation-ux.md` for the exact state and result contracts.


### P8 opt-in activation

Push and Notifications are disabled unless the PWA configuration enables them. They reuse the existing framework-owned Service Worker capability and `write-output` grant; P8 adds no plugin permission and no plugin-owned emitted file.

```ts
pwa({
  push: true,
  notifications: true
})
```

This config only enables the worker/runtime contracts. It does not subscribe the user or request Notifications permission. Browser interaction remains explicit through `@vx-foundation/pwa/push` and `@vx-foundation/pwa/notifications`.


### Background capabilities (P9)

Background work is disabled by default and must use an explicit fallback. A project may enable only Background Sync:

```ts
pwa({
  background: {
    sync: {
      enabled: true,
      fallback: 'foreground'
    }
  }
})
```

Or opt into Periodic Background Sync independently:

```ts
pwa({
  background: {
    periodicSync: {
      enabled: true,
      fallback: 'foreground'
    }
  }
})
```

`enabled: true` means **the application permits VX to use that capability when the running browser actually exposes it**. It is not a support guarantee. Omitting `fallback: 'foreground'` is a configuration error, and enabling either family while `serviceWorker: false` is rejected.

At runtime import the optional entrypoint:

```ts
import { createPWABackgroundController } from '@vx-foundation/pwa/background'

const background = createPWABackgroundController()
const state = await background.refresh()

if (state.sync === 'available') {
  await background.registerSync({
    id: 'outbox-flush',
    endpoint: '/api/pwa/background/outbox-flush'
  })
}
```

The same registration call can be used without pre-checking: when native support is unavailable or native registration fails, VX performs the required one-shot foreground fallback and returns that mode to application code. The backend endpoint should therefore be idempotent and remain the source of truth for durable work.

## Foundation contract

P9 extends the same versioned PWA foundation established by P0–P8. Background capabilities are optional, capability-gated extensions layered on framework-owned Service Worker generation. Configuration records intent; runtime support is always feature-detected and a foreground fallback is mandatory.

### Public entrypoints

```text
@vx-foundation/pwa
@vx-foundation/pwa/config
@vx-foundation/pwa/contract
@vx-foundation/pwa/client
@vx-foundation/pwa/push
@vx-foundation/pwa/notifications
@vx-foundation/pwa/background
```

### Versioned artifacts

```text
PWA contract version                  1
Foundation schema version             1
Foundation artifact                   vx.pwa.json
Manifest artifact                     client/manifest.webmanifest
Manifest document URL                 /manifest.webmanifest
Service Worker script                 client/vx-service-worker.js
Service Worker descriptor manifest    client/vx.service-worker.json
Service Worker document URL           /vx-service-worker.js
Precache manifest                     client/vx.precache.json
Precache document URL                 /vx.precache.json
Runtime-cache manifest                client/vx.runtime-cache.json
Runtime-cache document URL            /vx.runtime-cache.json
Offline manifest                      client/vx.offline.json
Offline document URL                  /vx.offline.json
Update manifest                       client/vx.updates.json
Update document URL                   /vx.updates.json
```

Configuration revision, effective worker revision, precache revision, runtime-cache revision, offline revision, script fingerprint, manifest fingerprint, package version, and schema versions are separate values with separate meanings.

### P7 foundation artifact

When offline navigation is enabled, a browser build records:

```json
{
  "schema": "vx.pwa.foundation",
  "schemaVersion": 1,
  "contractVersion": 1,
  "package": "@vx-foundation/pwa",
  "packageVersion": "0.2.0",
  "phase": "installation-ux",
  "capabilities": {
    "foundation": "active",
    "manifest": "active",
    "service-worker": "active",
    "precache": "active",
    "runtime-cache": "active",
    "offline": "active",
    "updates": "active",
    "installability": "active",
    "push": "planned",
    "notifications": "planned",
    "background": "planned"
  }
}
```

The artifact includes the resolved build evidence for the enabled P1–P6 capabilities. P7 does not add another emitted runtime artifact: `installability: "active"` records that this package version exposes the P7 client contract. Whether a particular browser session is actually `installable`, `installed`, `standalone`, or `unsupported` is runtime state and is intentionally not frozen into `vx.pwa.json`. The complete foundation artifact receives its own SHA-256 fingerprint after the build summaries are assembled.

### Disabled states

`offline` is opt-in. When it is not configured, the installed package supports P5 but the project records `offline: "disabled"` once Service Worker ownership is active.

`runtimeCache: false` records `runtime-cache: "disabled"`; P3 precache and P5 offline navigation can remain independently active.

`precache: false` records `precache: "disabled"`; P4/P5 can remain active because their caches have separate ownership and manifests.

Using `precache: false`, `runtimeCache: false`, and no `offline` retains the P2 network-only Service Worker ownership lifecycle.

`serviceWorker: false` disables Service Worker ownership, precache, runtime cache, and offline navigation together while preserving Manifest/Icons behavior from P1.

`disabled` means the installed package supports the capability but project configuration opted out. `planned` means the installed package version does not yet activate that later phase. P7 installability has no project switch because it renders no UX by itself; applications opt in simply by importing the client API and choosing whether to show an install control.

### P6 update evidence

When updates are active, `vx.pwa.json` includes the `updates` artifact with `/vx.updates.json`, SHA-256 revision, strategy, coordination timeout, and the scope-specific registry cache name. The capability matrix marks `updates` as `active`; `updates: false` marks it `disabled`.

### P7 installability capability

When a Manifest is emitted, the foundation capability matrix marks `installability` as `active` and the current phase as `installation-ux`, even when Service Worker or later build-owned capabilities are explicitly disabled. This means the installed package exposes the P7 runtime controller; it does **not** mean the current browser has granted a callable install prompt. Runtime truth remains browser-owned and is available through `@vx-foundation/pwa/client`.


### P8 Push/Notifications capability states

P8 changes the meaning of the previously planned `push` and `notifications` entries: the installed package now supports them, but both resolve to `disabled` unless project configuration opts in. They become `active` independently.

```text
push:false, notifications:false -> phase installation-ux; both disabled
push:true,  notifications:false -> phase push-notifications; push active
push:false, notifications:true  -> phase push-notifications; notifications active
push:true,  notifications:true  -> phase push-notifications; both active
```

The capability state describes VX project configuration, not browser permission. Runtime `permission`, subscription availability, endpoint, expiration, and support remain browser/client state and are never frozen into `vx.pwa.json`.


### P9 Background capability states

P9 changes `background` from `planned` to an opt-in capability. It remains `disabled` unless at least one supported background family is configured with the required foreground fallback. Push and Notifications remain independent; enabling P9 does not enable either P8 capability.

```text
background:false                           -> background disabled
background.sync enabled                    -> phase background-capabilities; background active
background.periodicSync enabled            -> phase background-capabilities; background active
both background families enabled           -> phase background-capabilities; background active
```

The foundation state is **configuration evidence**, not a claim that a browser implements Background Sync or Periodic Background Sync. Runtime truth is exposed by `@vx-foundation/pwa/background` as `unknown`, `available`, `unsupported`, or `disabled`. A native task is registered only after the active VX worker confirms that capability is configured and the required browser manager is feature-detected.

P9 emits no backend queue database and no scheduler service. Background task tags contain only a bounded task identifier and same-origin endpoint. The application backend remains authoritative for idempotency, authentication semantics, durable work state, retries beyond browser behavior, and any business payload.


### P10 Security & Storage capability

With a framework-owned Service Worker, `security-storage` is `active` and the foundation phase is `security-storage-governance`. `serviceWorker:false` leaves installability available but reports `security-storage: disabled`.

The foundation embeds the validated `PWASecurityArtifact`: scope/scope fingerprint, effective revision, worker fingerprint, managed cache/byte ceilings, private-response mode, Vary mode, cache-key mode, migration mode and purge mode. P10 does not implicitly activate Push, Notifications or Background.

## Development and build behavior

P13 preserves the P2–P12 runtime boundaries and adds production/deployment governance after framework-owned PWA outputs are finalized. It adds no plugin permission and does not enable a development Service Worker.

### `vx dev`

The integration participates in Plugin API lifecycle and diagnostics, but the production Service Worker is **not registered** during normal `vx dev`.

```text
VX_PWA_DEV_SERVICE_WORKER_DISABLED
```

This keeps persistent Cache Storage state from masking HMR behavior. P3/P4/P5/P6 are production Service Worker contracts, not dev-server cache layers. P7's client controller is SSR-safe and does not create install UI during development.

### `vx build`

The browser build order is intentional:

1. PWA configuration and metadata are resolved;
2. the integration registers `rel="manifest"` and a declarative `ServiceWorkerDescriptor` containing bounded P3/P4/P5 policies;
3. the application/Router graph is finalized;
4. Vite emits the browser graph;
5. VX consumes the private Vite manifest and identifies the static critical graph;
6. the Asset Pipeline emits `vx.assets.json` with final URLs, bytes, kinds, SRI metadata, and critical markers;
7. P3 resolves exact precache entries and full SHA-256 revisions;
8. P4 normalizes runtime-cache rules and derives framework-owned cache names/revisions;
9. P5 validates `offline.fallback` against the final VX route graph and derives the offline revision/cache names;
10. VX emits `client/vx.precache.json` when P3 is active;
11. VX emits `client/vx.runtime-cache.json` when P4 is active;
12. VX emits `client/vx.offline.json` when P5 is active;
13. P6 derives `client/vx.updates.json` from update policy plus the exact current cache names;
14. VX generates `client/vx-service-worker.js` and `client/vx.service-worker.json` from the completed contracts;
15. client security reporting scans the generated worker;
16. Core enters integration `buildEnd`; PWA resolves framework evidence and emits late framework-owned outputs such as `client/manifest.webmanifest` and `vx.pwa.json`;
17. the bundler emits `client/vx.pwa-deployment.json` from the now-complete browser/PWA output;
18. the configured deployment adapter snapshots/translates that completed output for Node, Vercel, Netlify, Cloudflare, Static, or a custom adapter;
19. bundle analysis, artifact fingerprint, final `vx.build.json`, and incremental build-cache metadata are calculated from the post-integration/post-adapter tree.

P5 route validation uses the same final Router graph used to produce route/build metadata. The PWA plugin itself does not receive arbitrary Router filesystem access.

### Build cache replay

A reused deterministic `BuildResult` retains:

```text
serviceWorkerScript
serviceWorkerManifest
serviceWorkerEffectiveRevision
precacheManifest
precache summary
runtimeCacheManifest
runtimeCache summary
offlineManifest
offline summary
updatesManifest
updates summary
pwaDeploymentManifest
pwaDeployment policy
```

Fresh and cache-reused builds expose the same PWA evidence to tooling. On deterministic cache replay, late integration outputs are re-run and their resulting artifact fingerprint must remain identical or VX fails with `VX_BUILD_CACHE_REPLAY_DRIFT`.

### Independent capability switches

Manifest-only:

```ts
pwa({ serviceWorker: false })
```

Disable P3 only:

```ts
pwa({ precache: false })
```

Disable P4 only:

```ts
pwa({ runtimeCache: false })
```

P5 is opt-in and is absent unless `offline` is configured:

```ts
pwa({ offline: { fallback: '/offline' } })
```

P6 is enabled by default when Service Worker ownership is enabled and can be disabled independently:

```ts
pwa({ updates: false })
```

### Still outside the PWA core through P10

```text
generic fetch/API caching through the navigation layer
cross-origin offline navigation
query-string document persistence
mutation/form/action replay
blind cache-prefix cleanup
forced controller replacement with clients.claim()
generic server-side push delivery infrastructure
unbounded or arbitrary background task execution
background scheduler guarantees
synthetic/manual-install emulation when the browser exposes no programmatic prompt
```

### Build contract diagnostics

P4 also fails closed with `VX_PWA_RUNTIME_CACHE_ARTIFACT_MISSING` if an enabled runtime-cache contract is not returned by the bundler.

P5 fails closed when the route graph or fallback contract cannot be proven, including:

```text
VX_PWA_OFFLINE_ROUTE_GRAPH_REQUIRED
VX_PWA_OFFLINE_FALLBACK_ROUTE_NOT_FOUND
VX_PWA_OFFLINE_FALLBACK_DYNAMIC_ROUTE_DENIED
VX_PWA_OFFLINE_FALLBACK_PAGE_REQUIRED
VX_PWA_OFFLINE_FALLBACK_REDIRECT_DENIED
VX_PWA_OFFLINE_FALLBACK_PRIVATE_ROUTE_DENIED
VX_PWA_OFFLINE_ARTIFACT_MISSING
```

Invalid returned offline evidence is rejected by the PWA resolver rather than being accepted as partial PWA state.

### P6 build contract diagnostics

P6 fails closed with `VX_PWA_UPDATE_ARTIFACT_MISSING` when updates are enabled but the bundler does not return the framework-owned update evidence. Invalid returned evidence is rejected with `VX_PWA_UPDATE_ARTIFACT_INVALID`. `VX_PWA_UPDATES_REQUIRES_SERVICE_WORKER` prevents an update lifecycle without Service Worker ownership.

### P7 build/runtime boundary

`vx build` marks `installability: "active"` and phase `installation-ux` in `vx.pwa.json` whenever the PWA Manifest is emitted, including configurations that disable the Service Worker or later build-owned capabilities. No `vx.installability.json` file is generated. Runtime state belongs to the browser session and is intentionally evaluated by `@vx-foundation/pwa/client` rather than guessed at build time.


### P8 build/runtime boundary

`push` and `notifications` normalize to `false` by default. When enabled, their declarative descriptor fields are included in the Service Worker configuration revision, so changing a P8 policy changes the generated worker revision deterministically. `vx.service-worker.json` records `sendsPush: false`, application-explicit permission prompting, and the exact P8 worker lifecycle events.

`vx dev` still does not install the production Service Worker. P8 controllers are SSR-safe and do not request permission or create a Push subscription by import/construction. Production build owns worker generation; the application's backend separately owns authenticated subscription persistence and Web Push delivery.


### P9 build/runtime boundary

`background` normalizes to `false` by default. There is deliberately no `background: true` shorthand because every enabled family must name its required fallback. The accepted shape is explicit:

```ts
pwa({
  background: {
    sync: { enabled: true, fallback: 'foreground' },
    periodicSync: { enabled: true, fallback: 'foreground' }
  }
})
```

An enabled background capability requires Service Worker ownership; otherwise configuration fails closed. The generated descriptor and `vx.service-worker.json` record configured intent, runtime feature-detection requirements, the mandatory foreground fallback, and—in the periodic case—that scheduling is browser-controlled.

`vx build` never claims native support. `@vx-foundation/pwa/background` queries the active VX worker to prove the capability is configured, then feature-detects `registration.sync` or `registration.periodicSync` in the running browser. Missing APIs or native registration failure trigger the configured one-shot foreground fallback rather than a fabricated background implementation.


### P10 build boundary

`vx build` now always emits `client/vx.pwa-security.json` when the VX Service Worker is present. Build validation rejects non-`none` `updateViaCache`, unsafe scope/origin contracts, managed storage above the hard 256 MiB/32-cache ceiling, and invalid worker/cache descriptors. Runtime/offline manifests are P10 schema version 2 and their cache names include the scope fingerprint.

`vx dev` continues to avoid Service Worker registration, so HMR is not captured by persistent P10 caches. P10 security diagnostics are production worker diagnostics, not a reason to enable a dev worker.


### P13 production/deployment boundary

After the browser/PWA artifacts are complete, `vx build` emits `client/vx.pwa-deployment.json`. This artifact is the canonical source for production Cache-Control semantics: Service Worker `no-cache` when a worker exists, manifest revalidation, only emitted PWA metadata at `no-cache`, revisioned `/assets/*` one-year immutable, and revalidation for unrevisioned Node static output. Manifest-only builds keep `serviceWorker: false` and never fabricate a worker probe/header rule.

Official adapters consume the same artifact instead of carrying independent policy tables. Node applies it in the generated static-file handler; Vercel emits Build Output header routes; Netlify and Cloudflare emit guarded `_headers` in the platform static directory; Static emits a portable `_headers` file. Existing portable Cache-Control rules that can match a protected PWA path cause `VX_PWA_DEPLOYMENT_CUSTOM_CACHE_CONTROL_CONFLICT`.

Production CI can additionally call `validatePWADeployment()` from `@vx-foundation/pwa/deployment` against the deployed origin. This verifies actual public response headers and catches CDN/reverse-proxy drift that cannot be proven from build output alone.


### P14 real-browser validation boundary

P14 keeps browser execution separate from normal build verification. `pnpm verify:pwa` validates the matrix definition, suites, CI wiring and Stable evidence contract. `pnpm test:pwa:browser` builds the required PWA/Form dependencies and executes `tests/playwright.pwa.config.ts` in Chromium, Firefox and WebKit against a fixture whose Service Worker is generated by the real VX bundler.

The environment matrix has 18 cells: JavaScript on/off × online/offline/flaky × fresh/existing/update-available. Persistent-profile cases prove existing installed worker/cache behavior with JavaScript disabled. Native browser/OS installation UI is not faked by this suite; Stable also requires `release/evidence/pwa-native-installation.json` to be completed and SHA-256 integrity-sealed.
