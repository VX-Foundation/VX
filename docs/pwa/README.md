# VX PWA

`@vx-foundation/pwa` is the optional Progressive Web App integration for VX. Projects that do not install and explicitly activate the package carry no PWA package dependency or PWA build behavior.

The current implementation is **P15 — Documentation + Release Gate**. P0–P14 remain intact. P15 makes delivery completeness machine-verifiable: every PWA phase from P15 onward must ship implementation, tests, canonical `docs/`, generated `apps/docs`, executable or copyable examples, diagnostics, DevTools evidence when runtime observability applies, and a release gate in the same change.

P8 Push/Notifications and P9 Background remain independent opt-in capabilities. P10 Security & Storage Governance remains mandatory whenever VX owns a Service Worker. P14 real-browser evidence and native-install device evidence remain prerequisites for a future Stable declaration; P15 does not promote `0.2.0/next` to Stable.

The PWA plugin does not expose arbitrary executable Service Worker injection. It registers typed descriptors and the VX bundler generates framework-owned worker/cache/deployment artifacts.

## Canonical documentation

`docs/pwa/` intentionally has one stable information architecture. The same pages are generated under `/pwa` in `apps/docs`.

- `installation.md` — package installation, explicit activation, foundation artifacts/capabilities, development and build behavior.
- `manifest.md` — Web App Manifest generation, document linking, scope/start URL, shortcuts and screenshots.
- `icons.md` — automatic/explicit icons, maskable resources, dimensions, asset fingerprints and diagnostics.
- `service-worker.md` — framework ownership, scope/origin, registration and install/activate/fetch/message lifecycle.
- `precache.md` — final Asset Graph selection, budgets, SHA-256 integrity and deterministic cache behavior.
- `runtime-caching.md` — runtime strategies, request/response eligibility, TTL and byte/entry budgets.
- `offline.md` — Router-aware offline navigation, public-document cache and fallback security.
- `updates.md` — update strategies, revision-gated activation and multi-tab cleanup.
- `installation-ux.md` — application-controlled installability state and explicit `pwa.install()` behavior.
- `push-and-notifications.md` — opt-in Push subscriptions, server persistence/reconciliation and explicit notification permission.
- `background-capabilities.md` — feature-detected Sync/Periodic Sync with mandatory foreground fallback.
- `security.md` — same-origin ownership, code/storage integrity, private-response denial, budgets, migration, purge and rollback.
- `router-and-data.md` — Forms/Actions mutation identity, Render Fabric invalidation and PWA cache coordination without double mutation.
- `devtools.md` — PWA inspection, storage accounting, security diagnostics and `Why cached?` provenance.
- `deployment.md` — production Cache-Control contract, official adapters and post-deploy validation.
- `testing.md` — P14 real-browser matrix, fault injection and native-install evidence boundary.
- `troubleshooting.md` — diagnostics, failure causes and recovery guidance.

## Phase delivery contract

The machine-readable rule lives in `quality/pwa-phase-delivery-contract.json` and is verified by `scripts/verify-pwa-release-contract.mjs`.

Every phase covered by that contract must declare evidence for:

```text
implementation
tests
docs
apps/docs
examples
diagnostics
DevTools when applicable
release gate
```

A DevTools entry is conditional only when the phase has no runtime state to observe. In that case the phase must record `applicable: false` plus a reason; silently omitting DevTools evidence is not accepted.

The gate is included in `pnpm verify:pwa`, therefore it is transitively required by `release:stable:check`.

## Current release status

```text
framework       0.2.0
channel         next
PWA phase       P15
Stable          blocked until all Stable evidence passes
```

P15 reorganizes documentation and enforces release completeness. It does not weaken P10, replace P14 browser E2E, or fabricate the still-pending native-install device evidence.
