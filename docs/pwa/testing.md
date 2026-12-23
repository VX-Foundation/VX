# Testing

P14 is the browser-behavior gate for VX PWA Core. Unit tests, generated-worker parsing, and isolated contract verifiers remain necessary, but they are not sufficient evidence for Service Worker lifecycle, Cache Storage, browser update behavior, offline navigation, multi-tab replacement, or recovery after corrupted persisted data.

The canonical machine-readable matrix is `quality/pwa-stable-test-matrix.json`. The real-browser suites live under `tests/pwa/` and run through `tests/playwright.pwa.config.ts` against Chromium, Firefox, and WebKit.

## Stable scenarios

Before PWA Core can be declared Stable, the browser suite covers all of these scenario families:

- install;
- update;
- offline;
- recovery;
- cache;
- navigation;
- assets;
- Forms;
- Auth;
- storage;
- multiple tabs;
- Service Worker replacement;
- corrupted cache;
- network timeout;
- slow network;
- reload during update;
- unregister/reinstall.

The fixture is not backed by a hand-written fake Service Worker. `tests/pwa/prepare-fixture.mjs` invokes the built VX bundler and generates the framework-owned worker, P10 security/storage artifacts, P13 deployment contract, precache, runtime cache, offline metadata, and update metadata used by the browser.

## Environment matrix

P14 executes the complete 2 × 3 × 3 matrix:

```text
JavaScript
├── on
└── off

Network
├── online
├── offline
└── flaky

Installation state
├── fresh
├── existing
└── update-available
```

That is 18 explicit environment cells. The expected outcome of every cell is recorded in `quality/pwa-stable-test-matrix.json`; a verifier rejects duplicate, omitted, or unknown cells.

This matrix is deliberate rather than a decorative Cartesian product. For example, JavaScript-off existing-install tests seed a persistent browser profile with a real PWA first, close it, reopen the same profile with JavaScript disabled, and prove that previously installed worker/cache behavior survives independently from application JavaScript.

## Browser engines

The dedicated config runs three projects:

```text
pwa-chromium
pwa-firefox
pwa-webkit
```

Cross-browser assertions use page-observable Web APIs such as `navigator.serviceWorker`, Cache Storage, worker messages, navigation results, and the VX read-only PWA inspector. VX does not make its Stable contract depend on a Chromium-only Playwright Service Worker inspection helper.

## Install versus native installation UI

P14 distinguishes two meanings of "install".

### Automated install lifecycle

The browser E2E suite proves the web-platform lifecycle that VX owns:

```text
register
→ install
→ waiting/activate
→ controller
→ update/replacement
→ unregister
→ register again
```

It also proves the P7 guarantee that framework/runtime code does not automatically trigger an install prompt.

### Native browser/OS install surface

The browser/OS UI used to add an application to the launcher, dock, home screen, or installed-app registry is not treated as a portable Web API. VX therefore does not fabricate an automated success result for that surface.

Stable requires a separate device/browser-lab evidence record at:

```text
release/evidence/pwa-native-installation.json
```

That record must be completed and integrity-sealed before `release:stable:check` can pass. It covers user-triggered native installation, standalone launch where supported, uninstall, reinstall, update of an installed launch, and offline launch of an existing installation.

## Lifecycle suite

`tests/pwa/lifecycle.spec.ts` proves:

- fresh installation reaches the expected generated worker revision;
- an existing installation controls another same-scope tab;
- an available update remains waiting until explicitly authorized under the VX update policy;
- Service Worker replacement reaches the exact expected revision;
- multiple tabs converge after replacement without duplicate business mutation execution;
- reload during an update preserves a coherent controller state;
- unregister/reinstall produces a fresh registration instead of relying on stale in-memory state.

The test server provides v1 and v2 builds generated from the same VX bundler so replacement is a real byte/revision transition.

## Offline, cache, assets, and recovery suite

`tests/pwa/offline-cache.spec.ts` proves:

- a cached public route remains navigable offline;
- an uncached navigation falls back through the VX offline contract;
- critical revisioned assets remain available from precache;
- runtime-cached assets are served when the origin disappears;
- network recovery returns navigation to the live origin;
- managed storage reported by P12 reflects resources actually persisted by the worker;
- a deliberately corrupted persisted document is rejected by the P10 digest check, removed, diagnosed, and never served as trusted content;
- navigation timeout falls back according to the configured network-first timeout;
- a merely slow but successful origin remains network-first;
- a flaky connection can recover from previously verified cache state.

## Forms and Auth suite

`tests/pwa/forms-auth.spec.ts` proves the Router + Forms + Render Fabric mutation contract in the browser.

The server uses the real Forms server primitive and `MutationLedger`. A mutation identity is reused for retries/replay, so:

```text
same mutation id + same semantic payload
→ one business effect
→ subsequent delivery is a replay receipt
```

The suite covers:

- enhanced duplicate delivery;
- JavaScript-off native form submission and 303 redirect;
- offline foreground replay using the original mutation identity;
- authenticated/private pages never entering the public managed cache.

This does not claim global distributed exactly-once execution. Durable multi-instance deployments still require the application to persist the idempotency identity with the business effect in the authoritative datastore.

## Network failure controls

The fixture server exposes test-only fault controls for:

```text
none
slow
timeout
flaky connection termination
```

Those controls affect the real HTTP requests seen by the generated worker. The browser tests do not replace the worker fetch handler with a unit-test mock.

## Commands

Static matrix/CI wiring verification:

```bash
node scripts/verify-pwa-test-matrix.mjs
```

Real-browser PWA matrix:

```bash
pnpm test:pwa:browser
```

Stable-oriented PWA verification:

```bash
pnpm verify:pwa:stable
```

`pnpm verify:pwa` validates the P14 matrix definition and wiring, but intentionally does not start three browser engines itself. CI runs `pnpm test:pwa:browser` in the browser job after installing Chromium, Firefox, and WebKit.

## Stable release gate

A Stable release requires both:

```text
artifacts/pwa/phase14-browser-evidence.json
release/evidence/pwa-native-installation.json
```

The browser artifact is generated only by the Playwright run and contains 51 scenario cells (17 scenarios × 3 engines) plus 54 environment cells (18 combinations × 3 engines). It is bound to the source revision, workflow run, matrix SHA-256 digest, and its own evidence digest. A boolean environment variable is not accepted as browser proof.

`release:stable:check` invokes:

```text
verify:pwa
→ verify-pwa-test-matrix --stable-evidence
→ v1 readiness
→ public API compatibility
```

The P14 source can therefore be complete while Stable remains blocked. A pending device-lab record is an intentional release blocker, not a test failure hidden by the framework.

## What P14 does not claim

P14 does not claim:

- that Playwright can automate every browser/OS installation surface;
- universal browser support for non-standard PWA capabilities;
- deterministic browser-controlled Periodic Background Sync scheduling;
- immunity from external CDN/proxy header drift without P13 post-deploy verification;
- distributed exactly-once business mutation execution;
- that one browser engine is sufficient evidence for the PWA lifecycle.

## P15 phase-delivery release gate

P15 adds a second kind of Stable evidence: every governed PWA phase must be complete as a repository change, not merely functional in isolation. `quality/pwa-phase-delivery-contract.json` requires implementation, tests, canonical `docs/pwa` chapters, generated `/pwa` pages in `apps/docs`, examples, explicit diagnostics, DevTools evidence when runtime observability applies, and release-gate wiring.

Run the focused gate with:

```bash
pnpm verify:pwa:release-contract
```

The gate also checks that generated documentation is current. `pnpm verify:pwa` includes it, and `release:stable:check` already depends on `verify:pwa`, so documentation/example/diagnostic drift is release-blocking rather than advisory.
