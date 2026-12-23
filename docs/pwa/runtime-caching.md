# Runtime caching

Runtime caching is a bounded same-origin subresource optimization governed by explicit strategies and P10 storage/security rules.

## Policies

P4 adds bounded runtime caching for **same-origin subresources** that were not already satisfied by P3 precache. It does not turn the Service Worker into a generic proxy and it does not own navigation/offline routing; when configured, P5 owns that separate navigation path.

### Defaults

When the Service Worker is enabled, `runtimeCache` defaults to two conservative rules:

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
    fonts: {
      strategy: 'cache-first',
      maxEntries: 32,
      maxBytes: 32 * 1024 * 1024,
      maxResponseBytes: 8 * 1024 * 1024,
      maxAgeSeconds: 365 * 24 * 60 * 60
    }
  }
})
```

Styles, scripts, and media remain opt-in.

### Supported resources

```text
images   → Request.destination = image
fonts    → font
styles   → style
scripts  → script / worker / sharedworker
media    → audio / video / track
```

P4 deliberately does not match `document`, navigation requests, or the empty destination used by generic `fetch()`/API traffic.

### Strategies

```text
network-only
cache-only
cache-first
network-first
stale-while-revalidate
```

Example:

```ts
pwa({
  runtimeCache: {
    styles: {
      strategy: 'network-first',
      networkTimeoutMs: 2500,
      maxEntries: 48,
      maxBytes: 12 * 1024 * 1024,
      maxResponseBytes: 2 * 1024 * 1024,
      maxAgeSeconds: 7 * 24 * 60 * 60
    },
    scripts: {
      strategy: 'network-only'
    }
  }
})
```

`networkTimeoutMs` is accepted only by `network-first`.

### Precache wins

A pathname present in P3 `VX_PRECACHE_URLS` is resolved by the revisioned precache first. Runtime-cache rules do not duplicate those entries.

```text
request
  ↓
exact P3 precache member? ── yes → precache
  │
  no
  ↓
P4 resource rule? ────────── no → normal browser network
  │
  yes
  ↓
runtime strategy
```

### Disable P4

```ts
pwa({
  runtimeCache: false
})
```

This records `runtime-cache: "disabled"`. P3 precache remains available unless separately disabled.

`serviceWorker: false` disables Service Worker ownership, precache, and runtime caching together.

## Security and budgets

P4 treats runtime Cache Storage as persistent application state. A response is not cached merely because a strategy requests caching.

### Request eligibility

Runtime caching is bypassed when any of these conditions is true:

```text
method is not GET
navigation request
cross-origin URL
query string present
Authorization request header present
Range request header present
request destination is not a supported P4 subresource
pathname belongs to P3 precache
```

Generic `fetch()`/API traffic is outside P4 because its request destination is not one of the supported resource classes.

### Response eligibility

VX does not persist responses that are opaque, redirects, unsuccessful, or not status 200.

The response is also rejected when `Cache-Control` contains:

```text
private
no-store
no-cache
must-revalidate
proxy-revalidate
```

`Vary: *` is rejected.

For a credentialed request (`credentials !== 'omit'`), runtime persistence requires an explicit public signal:

```http
Cache-Control: public, max-age=...
```

or:

```http
X-VX-PWA-Cache: public
```

This is fail-closed. P4 does not infer that a credentialed response is public merely because it is an image, font, script, style, or media resource.

### Response byte limit

`maxResponseBytes` is enforced twice:

1. `Content-Length` can reject an obviously oversized response before body buffering;
2. the actual cloned body length is checked before persistence.

A response that exceeds the limit is returned normally but is not cached.

### Cache budgets

Each rule owns two framework-derived Cache Storage names:

```text
vx-runtime-<resource>-<policy fingerprint>
vx-runtime-<resource>-<policy fingerprint>-meta
```

The first cache stores original response clones. The second is a metadata sidecar containing `storedAt` and measured byte count for the same request URL. Plugins do not choose either name.

Each rule has:

```text
maxEntries
maxBytes
maxResponseBytes
maxAgeSeconds
```

After a write, VX removes expired/invalid response+metadata pairs and then evicts the oldest stored pairs until both `maxEntries` and `maxBytes` are respected. P4 currently uses **oldest-store eviction**, not a claim of perfect LRU semantics.

### Response fidelity

VX does not insert internal `x-vx-*` metadata headers into the cached application response. The original response clone is written to the resource cache so browser response semantics are preserved; cache accounting lives in the separate metadata sidecar.

Missing, malformed, or expired sidecar metadata makes the resource entry invalid and both sides are deleted together.

### Cache cleanup boundary

P4 does not enumerate and delete every cache created by an older worker revision. Multi-tab safe cleanup remains `deferred-to-update-lifecycle` and belongs to P6.

### Framework-owned output

The P4 manifest is:

```text
client/vx.runtime-cache.json
```

It is reserved by the Plugin Host. Even a plugin with `emit-file` and `write-output` cannot replace it; attempts fail with `VX_PLUGIN_FRAMEWORK_OUTPUT_DENIED`.
