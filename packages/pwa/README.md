# @vx-foundation/pwa

> **Stability: experimental.** Published for evaluation. Its API can change or be removed in any release. See the [stability policy](https://github.com/VX-Foundation/vx/blob/main/docs/STABILITY.md).

Optional Progressive Web App integration for VX.

```bash
npm install @vx-foundation/pwa
```

```ts
import { pwa, pwaGrant } from '@vx-foundation/pwa/config';

export default defineConfig({
  integrations: [pwa({
    name: 'My App',
    icons: 'auto',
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
    },
    updates: {
      strategy: 'prompt',
      coordinationTimeoutMs: 1500
    }
  })],
  plugins: { grants: { '@vx-foundation/pwa': pwaGrant() } }
});
```

Current release-governance boundary: **P15 — Documentation + Release Gate**. P13 production/deployment semantics and P14 real-browser testing remain intact; P15 makes phase completeness machine-verifiable and consolidates the canonical manual into the stable `docs/pwa/` information architecture mirrored at `/pwa` in `apps/docs`.

P6 update behavior remains unchanged: `prompt` is the default update policy; activation names the exact waiting SHA-256 revision; cleanup uses the exact scope registry and preserves unknown/unregistered caches.

P7 browser applications may use:

```ts
import { pwa } from '@vx-foundation/pwa/client'

pwa.state
pwa.installable
pwa.installed
pwa.standalone
pwa.unsupported

await pwa.install()
```

VX captures a browser-provided `beforeinstallprompt` event for application-controlled use, but never calls its `prompt()` method until application code invokes `pwa.install()`. `unsupported` means no programmatic prompt is currently available to VX; it does not claim that browser-owned manual installation is impossible. The same client entrypoint continues to expose `checkPWAUpdate()`, `activatePWAUpdate()`, `onPWAUpdate()`, and `onPWAInstallability()`.

See `docs/pwa` in the VX repository for the complete contract.


P8 Push is explicit:

```ts
import { createPWAPushController } from '@vx-foundation/pwa/push'

const push = createPWAPushController()
const subscription = await push.subscribe({
  applicationServerKey: PUBLIC_APPLICATION_SERVER_KEY
})
// Send `subscription` to your authenticated application backend for persistence.
```

Notifications are independent and explicit:

```ts
import { createPWANotificationsController } from '@vx-foundation/pwa/notifications'

const notifications = createPWANotificationsController()
await notifications.requestPermission()
```

The application backend owns Web Push delivery. `@vx-foundation/pwa` deliberately provides no `sendPush()` API, provider account, private-key storage, or subscription database. See `docs/pwa/push-and-notifications.md`.


P9 background execution is explicit and optional:

```ts
// vx.config.ts
pwa({
  background: {
    sync: { enabled: true, fallback: 'foreground' },
    periodicSync: { enabled: true, fallback: 'foreground' }
  }
})
```

```ts
import { createPWABackgroundController } from '@vx-foundation/pwa/background'

const background = createPWABackgroundController()
await background.refresh()

const result = await background.registerSync({
  id: 'outbox-flush',
  endpoint: '/api/pwa/background/outbox-flush'
})
```

`result.mode` is `background` only when the configured native capability exists and registration succeeds. Otherwise VX performs the mandatory one-shot foreground request and returns `foreground-fallback`. Periodic fallback is not a synthetic periodic scheduler. See `docs/pwa/background-capabilities.md`.


## P10 Security & Storage Governance

Every framework-owned Service Worker emits `/vx.pwa-security.json`. Use `@vx-foundation/pwa/security` to observe security diagnostics or explicitly purge VX-managed caches for the active scope. Generic private-response caching remains denied by default; credentialed persistence requires explicit public response policy.

## Render Fabric cache coordination

`@vx-foundation/pwa/cache-coordinator` is the opt-in browser API for the shared Render Fabric invalidation envelope. `invalidatePWACache({ tags, mutationId, source })` emits cache invalidation only; it never replays a Form or Server Action. `onPWACacheCoordination()` observes `marked-stale`, `no-match`, or `unsupported` results from the framework-owned Service Worker.

Router-managed public documents can carry bounded `X-VX-Render-Tags`. The P10-governed worker stores those tags in its metadata sidecar and marks matching current-scope documents stale when the Router emits `vx:render-fabric:invalidate`. Runtime/Data remains the owner of offline business mutation replay and preserves the original mutation identity.


P13 deployment verification:

```ts
import { assertPWADeployment, validatePWADeployment } from '@vx-foundation/pwa/deployment'

const result = await validatePWADeployment('https://app.example')
assertPWADeployment(result)
```

Official Node, Vercel, Netlify, Cloudflare Workers/Pages and Static adapters consume the build-owned `vx.pwa-deployment.json` contract when their deployment format supports static response headers. External CDN/proxy overrides are not trusted; validate the public origin in deployment CI. See `docs/pwa/deployment.md`.


## P14 Stable browser matrix

The Stable PWA gate includes real Playwright execution in Chromium, Firefox and WebKit using the framework-generated Service Worker. The canonical `quality/pwa-stable-test-matrix.json` records 17 scenario families and the complete 18-cell JavaScript on/off × online/offline/flaky × fresh/existing/update-available matrix. Run `pnpm test:pwa:browser` for the browser suite and `pnpm verify:pwa:stable` for the Stable-oriented PWA gate.

Native browser/OS installation UI is a separate device-lab evidence requirement (`release/evidence/pwa-native-installation.json`); VX does not report that surface as proven merely because Service Worker E2E passed.


## P15 Documentation + Release Gate

`quality/pwa-phase-delivery-contract.json` defines the delivery rule effective from P15. Every governed PWA phase must provide implementation, tests, canonical `docs/pwa` documentation, generated `/pwa` portal pages, examples, diagnostics, DevTools evidence when runtime observability applies, and a release gate. `pnpm verify:pwa:release-contract` validates that evidence and is part of `pnpm verify:pwa`, which is transitively required by `release:stable:check`.

Source-level examples live in `packages/pwa/examples/`. The canonical user documentation lives under `docs/pwa/` and is generated into `apps/docs` rather than maintained as a second manual by hand.
