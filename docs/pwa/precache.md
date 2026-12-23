# Precache

Precache is derived from the final VX Asset Graph and remains bounded, deterministic and integrity-checked.

## Asset Graph contract

P3 connects the framework-owned Service Worker to the **final browser Asset Manifest**. VX does not scan `dist/` with ad-hoc globs and does not ask the Service Worker to discover resources at runtime.

### Default policy

Precache is enabled by default when the PWA Service Worker is enabled:

```ts
pwa({
  name: 'My App'
})
```

The normalized default is:

```ts
precache: {
  strategy: 'critical',
  additionalAssets: [],
  maxEntries: 128,
  maxBytes: 20 * 1024 * 1024,
  maxAssetBytes: 4 * 1024 * 1024
}
```

`strategy: 'critical'` means VX starts with the static browser graph reported by the Vite build: the client entry, its static imports, emitted CSS, and statically associated assets. These resources are marked `critical` in `vx.assets.json`.

### Explicit additional assets

A project may add exact local URLs:

```ts
pwa({
  precache: {
    additionalAssets: [
      '/brand/logo.png',
      '/fonts/outfit.woff2'
    ]
  }
})
```

Rules:

- entries are same-origin root-relative paths;
- query strings, fragments, `..`, protocol URLs, and protocol-relative URLs are rejected;
- no globbing is performed;
- the requested URL must exist in the final Asset Manifest;
- when the requested public file has a preferred immutable/fingerprinted output in `bySource`, VX precaches that immutable output rather than the preserved alias.

If `/brand/logo.png` maps to `/brand/logo.<hash>.png`, the latter becomes the actual precache entry.

### Output

P3 emits:

```text
client/vx.precache.json
```

The manifest contains:

```text
schema/version
strategy
configurationRevision
revision
cacheName
budgets
entryCount
totalBytes
entries[]
staleCacheCleanup
```

Each entry records:

```text
url
revision        full SHA-256
bytes
kind
integrity       when Asset Pipeline SRI is enabled
critical
sourcePath
```

The manifest is deterministic: the same final Asset Graph and PWA policy produce byte-identical output and the same revision.

### Exact fetch interception

P3 exact precache is **not** runtime caching. P4 now owns dynamic caching for separately configured, eligible subresources and always yields to this exact P3 set.

The generated worker only calls `event.respondWith()` when all of these are true:

1. request method is `GET`;
2. request origin equals the application origin;
3. the URL has no query string;
4. the pathname is an exact member of the P3 precache URL set.

The worker then uses the current revisioned precache with network fallback if an expected cached response is unexpectedly absent.

P3 itself does not dynamically add network responses to its revisioned precache. Requests outside the exact set may subsequently be evaluated by P4 runtime-cache rules; otherwise they remain untouched.

### Disable P3 while retaining P2

```ts
pwa({
  precache: false
})
```

The Service Worker remains active. If P4 runtime caching is enabled, eligible subresources can still use P4 policies; if `runtimeCache: false` is also set, the worker is P2 network-only. `vx.pwa.json` reports `precache: "disabled"`.

If `serviceWorker: false` is used, precache is also disabled. Explicitly requesting precache while disabling the Service Worker fails with `VX_PWA_PRECACHE_REQUIRES_SERVICE_WORKER`.

## Budgets and integrity

P3 treats precache as a bounded build artifact, not as an unlimited storage bucket.

### Budgets

The default policy is:

```text
maxEntries       128
maxBytes         20 MiB
maxAssetBytes     4 MiB
```

Projects can tighten or deliberately raise those limits:

```ts
pwa({
  precache: {
    maxEntries: 80,
    maxBytes: 12 * 1024 * 1024,
    maxAssetBytes: 2 * 1024 * 1024
  }
})
```

VX never silently drops entries to fit a budget. A build that cannot honor its declared policy fails with diagnostics such as:

```text
VX_PWA_PRECACHE_ENTRY_BUDGET_EXCEEDED
VX_PWA_PRECACHE_ASSET_BUDGET_EXCEEDED
VX_PWA_PRECACHE_TOTAL_BUDGET_EXCEEDED
```

An explicitly requested asset that is not in the final graph fails with:

```text
VX_PWA_PRECACHE_ASSET_NOT_FOUND
```

Unsupported asset kinds fail with:

```text
VX_PWA_PRECACHE_KIND_DENIED
```

Documents and Service Worker scripts are not P3 asset-cache entries. Navigation/offline documents belong to P5; worker source remains framework-owned lifecycle infrastructure. P4 runtime caches are separate from these P3 budgets and use their own per-resource limits.

### Build-time drift check

After `vx.assets.json` is built, the P3 planner reopens each selected output as a regular file. It rejects symbolic links and verifies that the byte length still matches the Asset Manifest before generating the precache contract.

This catches output mutation between Asset Manifest creation and Service Worker emission.

### Full SHA-256 revisions

Asset Manifest `contentHash` is optimized for build asset naming. P3 independently computes a **full SHA-256** over every selected output and records:

```text
sha256:<64 lowercase hexadecimal characters>
```

The P3 manifest itself also gets a full SHA-256 revision.

The worker's effective revision combines:

```text
Service Worker configuration revision
+
Precache Asset Graph revision
```

Therefore changing only a critical build asset still changes the effective Service Worker revision.

### Runtime install verification

During `install`, the generated worker:

1. opens the cache for the exact P3 revision;
2. fetches each entry with `cache: 'reload'`, `credentials: 'same-origin'`, and `redirect: 'error'`;
3. applies Asset Pipeline SRI metadata when present;
4. reads a cloned response body;
5. verifies the exact byte length;
6. computes SHA-256 with `crypto.subtle.digest`;
7. compares the result with the build-time revision;
8. only then stores the original response in Cache Storage.

If any entry fails, the current revision cache is deleted and the worker install rejects. The previous active worker remains authoritative.

### Old cache revisions

P3 deliberately does **not** enumerate and delete older `vx-precache-*` caches during activation.

Aggressive cleanup is unsafe while older tabs may still execute a previous application revision, especially when explicit `skipWaiting()` is eventually used. Multi-tab coordination and safe stale-revision cleanup belong to the P6 update lifecycle and later storage-governance work.

`vx.precache.json` records:

```text
staleCacheCleanup: deferred-to-update-lifecycle
```

This is intentional, not an unimplemented hidden cleanup path.
