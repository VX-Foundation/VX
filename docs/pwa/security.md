# Security

P10 makes Service Worker and persistent-cache security a prerequisite for PWA stability. This chapter combines the zero-trust ownership boundary with storage governance, integrity, migration, purge and diagnostics.

## Security and storage governance

P10 is the **stability gate for the framework-owned PWA Service Worker**. Whenever VX owns a Service Worker, Security & Storage Governance is active; it is not an optional cache mode layered on top of unsafe defaults.

The governing principle is fail-closed: a response, key, scope, worker, or persisted entry that cannot satisfy the declared contract is not silently treated as cacheable or trustworthy.

### Security artifact

Every production build with the VX Service Worker emits:

```text
client/vx.pwa-security.json
```

The public build summary is also exposed through `vx.pwa.json` as `security` and through `@vx-foundation/pwa/security`.

The artifact records the exact Service Worker scope, a scope fingerprint, effective revision, worker SHA-256 fingerprint, storage schema, cache budget, private-response policy, key-normalization policy, migration mode and purge mode.

```ts
import {
  onPWASecurityDiagnostic,
  purgePWAStorage
} from '@vx-foundation/pwa/security'
```

### Service Worker origin, URL and scope

VX owns one fixed worker URL:

```text
/vx-service-worker.js
```

The worker URL, descriptor manifest and registration scope must remain same-origin. The configured Service Worker scope may not be broader than the Web App Manifest scope, and the application start URL and offline fallback must remain inside that ownership boundary.

P10 requires:

```ts
serviceWorker: {
  updateViaCache: 'none'
}
```

`imports` and `all` are rejected with `VX_PWA_UPDATE_CACHE_POLICY_DENIED`. VX does not silently weaken this policy.

Before production registration and before an explicit update check, the generated browser bootstrap fetches the framework Service Worker descriptor and worker with `cache: 'no-store'`, same-origin credentials and `redirect: 'error'`. It verifies the descriptor contract and SHA-256 of the emitted worker before calling the registration/update path. Registration is then checked again for exact scope and script URL ownership.

The browser Service Worker registration API does not expose a generic application-supplied SRI parameter. Therefore VX describes this as **build/deployment fingerprint verification**, not as an impossible universal cryptographic pin against every network/deployment race.

### Cache namespace isolation

Runtime and offline cache names are bound to a SHA-256-derived fingerprint of the Service Worker scope. Two VX applications using different scopes on the same origin therefore do not intentionally share P10 runtime/offline namespaces.

Precache revisions already include the Service Worker configuration revision, which includes the scope. P10 additionally records every currently managed cache in a scope-specific security registry. The registry itself is stored inside a versioned SHA-256 envelope; a malformed envelope or digest mismatch is discarded fail-closed and emits `VX_PWA_PERSISTED_DATA_INTEGRITY_FAILED`:

```text
vx-pwa-security-registry-<scope fingerprint>
```

No purge routine deletes caches by broad prefix.

### Cache-key normalization

P10 managed runtime/offline keys are normalized to:

```text
origin + canonical pathname
```

A key is denied unless it is an exact same-origin `GET` URL without username/password material, query string or fragment. The stored Cache Storage request uses `credentials: 'omit'`; credential material is never part of the persisted key.

A rejected key produces:

```text
VX_PWA_CACHE_KEY_DENIED
```

P10 does not collapse query variants into the same cached object. Query-bearing runtime/doc requests are simply not persisted.

### Private and credentialed responses

Private-response caching is denied by default.

Runtime cache and visited-document persistence reject:

- `Authorization` requests, which are rejected before runtime-cache selection and emit `VX_PWA_PRIVATE_RESPONSE_CACHE_DENIED`;
- opaque and redirect responses;
- response URL/origin mismatch;
- `Cache-Control: private`;
- `no-store`, `no-cache`, `must-revalidate`, or `proxy-revalidate` responses;
- any `Vary` response other than `Accept-Encoding`;
- an observable `Set-Cookie` response.

Credentialed requests are cacheable only when the response provides **both** explicit public signals:

```http
Cache-Control: public
X-VX-PWA-Cache: public
```

This is intentionally stricter than inferring publicness from the absence of a private directive.

A denied authenticated/credentialed response emits:

```text
VX_PWA_PRIVATE_RESPONSE_CACHE_DENIED
```

Example diagnostic:

```text
VX_PWA_PRIVATE_RESPONSE_CACHE_DENIED
Route /account returned an authenticated or credentialed response.
Runtime cache requires an explicit public-cache policy and denied persistence.
```

P10 does not provide a built-in policy for persisting private/account responses. Applications needing private offline data should use a separately reviewed storage design rather than weakening the generic HTTP response cache.

#### `Set-Cookie` limitation

`Set-Cookie` is a forbidden response-header name in the Fetch model and may be filtered from script-visible response headers. VX therefore does **not** claim it can always directly observe that header inside a Service Worker. When it is observable, caching is denied with:

```text
VX_PWA_SET_COOKIE_CACHE_DENIED
```

The primary fail-closed defense for possible cookie-bearing requests is the request credential mode: non-`omit` requests require the two explicit public signals above. This protects the cache policy without pretending the platform exposes an API it may filter.

### `Vary` handling

P10 deliberately supports only an empty `Vary` value for runtime/document persistence. `Accept-Encoding` is the single ignored token: it selects the transport coding only, the worker always observes the decoded body, and the Node adapter sends it on every compressed response.

Any `Vary` response that names another header (or `*`) is denied with:

```text
VX_PWA_VARY_CACHE_DENIED
```

This is more conservative than trying to invent a partial `Vary` key implementation. Precache assets are build-fingerprinted and handled independently; they are not selected through the generic runtime-response cache policy.

### Navigation interception

Navigation interception remains opt-in through the P5 `offline` contract. Enabling the Service Worker alone does not turn all navigations into a cache-first application shell.

When offline navigation is enabled, only same-origin `GET` navigation is intercepted. `Authorization`/`Range` navigation is excluded, mutations are never replayed, the configured fallback must be an exact public static VX route, and query-bearing visited documents are not persisted.

The fallback itself is acquired with `credentials: 'omit'` and `redirect: 'error'`, is bounded to 4 MiB, receives its own SHA-256 metadata, and is revalidated before being served from persisted storage.

### Persisted data integrity

P10 verifies persisted bytes instead of trusting Cache Storage as an opaque truth source.

#### Precache

Precache assets are SHA-256 verified against the final Asset Graph during installation. P10 also rechecks byte length and SHA-256 before serving a persisted precache entry. A mismatch removes the entry and falls back to network.

#### Runtime cache

Each runtime entry stores a separate metadata record containing:

```text
schema
entry version
configuration revision
rule fingerprint
storedAt
byte length
SHA-256 digest
```

A read with missing, stale or mismatched metadata is purged. A byte/digest mismatch emits:

```text
VX_PWA_PERSISTED_DATA_INTEGRITY_FAILED
```

#### Offline documents and fallback

Visited documents use equivalent SHA-256 sidecar metadata. The offline fallback also has persisted digest metadata even when visited-document caching is disabled.

### Quota and budgets

P10 keeps the existing per-policy budgets and adds a build-time hard ceiling for VX-managed storage:

```text
maximum managed cache names: 32
maximum configured managed bytes: 256 MiB
```

The configured total includes precache bytes, runtime rule byte budgets, the offline fallback budget, and optional visited-document budget. A configuration exceeding the hard ceiling fails the build.

Runtime and document caches also continue enforcing:

```text
maxEntries
maxBytes
maxResponseBytes / maxDocumentBytes
TTL (maxAgeSeconds)
```

Oldest entries are evicted when a rule exceeds its entry/byte budget. Runtime budget refusal/eviction emits:

```text
VX_PWA_CACHE_BUDGET_EXCEEDED
```

These are VX policy budgets, not a promise about the browser's total storage quota. The browser may evict storage independently.

### Schema, migration and purge

P10 bumps the runtime-cache and offline manifests to version 2 and binds them to scope + configuration revision. Persisted entry metadata is explicitly schema/version checked on every read.

Migration mode is:

```text
scope-registry-plus-fingerprinted-cache-names
```

A changed policy/scope produces new fingerprinted names. P6 coordinated update cleanup remains responsible for retiring exact stale revision caches after safe activation; unknown/unregistered caches are preserved rather than deleted by prefix.

Applications can explicitly request a purge of VX-managed storage for the active scope:

```ts
purgePWAStorage()
```

The browser client resolves the active worker revision first and sends an exact-revision `purge-storage` command. The worker reads only its scope-specific P10 registry and deletes the exact recorded cache names. It does not erase arbitrary application Cache Storage.

Successful purge emits:

```text
VX_PWA_STORAGE_PURGED
```

### Rollback

P10 preserves the P6 rollback boundary:

- installation failure leaves the previous active worker in control;
- activation failure does not intentionally claim clients with the failed worker;
- `clients.claim()` remains disabled;
- `skipWaiting()` remains revision-gated;
- stale cache deletion is coordinated after successful activation, not during an unsafe install attempt.

Integrity failure of a newly generated precache causes installation to reject rather than replacing a known-good active worker.

### Diagnostics

Listen to security diagnostics explicitly:

```ts
const stop = onPWASecurityDiagnostic((diagnostic) => {
  console.log(diagnostic.code, diagnostic.pathname, diagnostic.reason)
})
```

P10 codes are:

```text
VX_PWA_PRIVATE_RESPONSE_CACHE_DENIED
VX_PWA_SET_COOKIE_CACHE_DENIED
VX_PWA_VARY_CACHE_DENIED
VX_PWA_CACHE_KEY_DENIED
VX_PWA_CACHE_REDIRECT_DENIED
VX_PWA_CACHE_BUDGET_EXCEEDED
VX_PWA_PERSISTED_DATA_INTEGRITY_FAILED
VX_PWA_SERVICE_WORKER_CODE_INTEGRITY_FAILED
VX_PWA_SERVICE_WORKER_OWNERSHIP_MISMATCH
VX_PWA_STORAGE_PURGED
```

Worker diagnostics are forwarded to the page as `vx:pwa:security-diagnostic`. Diagnostics are observational; they do not turn a denied cache operation into an allowed one.

### Stable gate

P10 is required before the PWA core can be considered Stable, but P10 alone does not mark the package Stable. Browser E2E/hardening, production adapter/header validation and the remaining roadmap gates still have to pass.

The machine-readable cache-key mode is `origin-plus-canonical-path`; the machine-readable Vary mode is `empty-only` (evaluated after dropping `Accept-Encoding`).

## Ownership boundary

PWA reaches persistent browser execution and storage. VX keeps those capabilities behind narrow, declarative contracts.

### P9 sandbox contract

`@vx-foundation/pwa` declares exactly:

```text
capabilities
  build
  emit-file
  document-metadata
  service-worker

permissions
  write-output

plugin-owned output scope
  vx.pwa.json
  client/manifest.webmanifest
```

The plugin does **not** own executable worker output or framework cache-policy metadata. VX owns and reserves:

```text
client/vx-service-worker.js
client/vx.service-worker.json
client/vx.precache.json
client/vx.runtime-cache.json
client/vx.offline.json
```

Even a plugin granted `emit-file` + `write-output` for one of these paths is rejected with `VX_PLUGIN_FRAMEWORK_OUTPUT_DENIED`.

### Typed Service Worker mediation

`ServiceWorkerDescriptor` remains declarative. P3/P4/P5 add only validated data descriptors: exact precache, bounded subresource runtime rules, and an exact offline fallback/document policy. They do not carry JavaScript callbacks, arbitrary fetch handlers, arbitrary cache names, remote acquisition code, or mutation replay logic.

The Plugin Host validates nested descriptors before the bundler receives them.

### P4 subresource boundary

Runtime cache remains limited to supported same-origin `GET` subresources. It bypasses navigation, generic API/fetch traffic, query-bearing URLs, cross-origin URLs, `Authorization`, `Range`, and exact P3 precache members.

Responses are not persisted when opaque/unsuccessful/redirected, `Vary: *`, or marked `private`, `no-store`, `no-cache`, `must-revalidate`, or `proxy-revalidate`. Credentialed requests require an explicit public cache signal.

### P5 navigation boundary

P5 handles only same-origin `GET` navigation requests. It rejects `Authorization`/`Range` navigation ownership and never queues or replays `POST`, VX Forms, server actions, RPC calls, or other mutations.

`offline.fallback` must be an exact static page route in the final VX Router graph. Redirect routes, dynamic routes, missing pages, and routes declared with private/partitioned cache scope are denied at build time.

The installed fallback is fetched with `credentials: omit`, `redirect: error`, and an HTML `Accept` header. Unsafe/private/non-HTML fallback responses make installation fail.

### Visited-document persistence

Visited documents are disabled by default. When enabled, persistence requires:

```text
same origin
GET navigation
no query string
successful non-redirect HTML
no forbidden Cache-Control directives
no Vary: *
no opaque response
explicit Cache-Control: public or X-VX-PWA-Cache: public
bounded response size
```

VX stores the original document response intact. `storedAt` and byte size live in a separate framework-owned metadata sidecar cache. TTL and oldest-store budget eviction never require mutating application response headers.

### Update safety

The worker still does not call `clients.claim()` automatically. `skipWaiting()` requires the exact effective worker revision. P5 deliberately retains old `vx-precache-*`, `vx-runtime-*`, `vx-offline-*`, and metadata caches because safe cleanup requires multi-tab/update coordination from P6.

### P6 update cleanup ownership

P6 reserves `client/vx.updates.json` as a framework-owned output. Cache cleanup never uses broad prefix deletion: the Service Worker deletes only exact stale cache names previously recorded in its scope-specific update registry. Unknown/legacy clients defer cleanup, and unregistered caches are preserved. `clients.claim()` remains disabled.


### P8 Push/Notifications ownership

VX owns validation and framework worker mediation, not delivery infrastructure. Browser public subscription records may cross the app/backend boundary, but application-server private keys never belong in VX browser configuration or emitted PWA artifacts. The application backend authenticates persistence, authorizes notification content, stores subscriptions, performs provider/Web Push delivery, rate-limits sends, and retires invalid endpoints.

Notification navigation is same-origin/root-relative, Push subscription endpoints must be HTTPS, worker subscription-change messages are only non-authoritative hints, and untrusted push envelopes are parsed against a bounded allowlist before presentation.


### P9 Background ownership

Background execution remains declarative and same-origin. `ServiceWorkerDescriptor.background` carries only enabled capability flags plus `fallback: "foreground"`; it cannot carry JavaScript handlers. The Plugin Host validates and preserves P8/P9 descriptors before bundling so Push, Notifications, and Background settings cannot silently disappear across the integration boundary.

P9 task tags are bounded and versioned. The task ID is restricted to a small safe character set, and the endpoint must be root-relative, same-origin, ASCII/percent-encoded, and free of traversal, fragments, raw spaces, backslashes, control characters, or protocol-relative forms. The worker rejects foreign/malformed tags rather than interpreting them.

The application backend owns the durable operation. VX does not persist arbitrary task payloads in the worker, does not manufacture credentials, does not replay generic Forms/actions, does not create an application job queue, and does not turn failed work into an unbounded retry loop. Foreground fallback uses the same endpoint contract and is explicit evidence that native background scheduling was unavailable or registration failed.


### P10 mandatory security/storage boundary

P10 makes security/storage governance mandatory whenever the framework Service Worker is enabled. Runtime and offline namespaces are scope-fingerprinted; `updateViaCache` must be `none`; the browser bootstrap verifies the emitted worker SHA-256 before registration/update checks and rejects scope/script ownership mismatch.

Generic runtime/document persistence is fail-closed for Authorization, redirects, opaque responses, private/non-storable Cache-Control, every `Vary` other than `Accept-Encoding`, and observable `Set-Cookie`. Credentialed requests require both `Cache-Control: public` and `X-VX-PWA-Cache: public`. Cache keys persist only origin + canonical path and never credential material.

Persisted precache/runtime/offline bytes are digest-checked before use. A scope registry supports exact purge/migration without broad prefix deletion. P10 emits `VX_PWA_PRIVATE_RESPONSE_CACHE_DENIED`, `VX_PWA_PERSISTED_DATA_INTEGRITY_FAILED` and the other codes documented in `security.md`.


### P13 deployment ownership

P13 treats HTTP cache headers as part of Service Worker/storage security. The Service Worker script is never emitted as long-lived immutable; `/vx-service-worker.js` requires `Cache-Control: no-cache`, while content-addressed `/assets/*` uses `public, max-age=31536000, immutable`. Manifest and framework metadata have separate revalidation policies.

Official adapters own the generated P13 Cache-Control rules for protected PWA static resources. A user `_headers` rule that can also set Cache-Control on those paths is rejected with `VX_PWA_DEPLOYMENT_CUSTOM_CACHE_CONTROL_CONFLICT` instead of relying on platform merge order. External proxies remain outside the build trust boundary, so `@vx-foundation/pwa/deployment` verifies the actual public responses read-only after deployment.
