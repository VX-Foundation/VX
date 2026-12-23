# Build metadata and manifests

A VX application build can emit several machine-readable contracts.

## `vx.build.json`

Written at the end of a successful non-reused build:

```json
{
  "version": 1,
  "mode": "production",
  "adapter": "node",
  "targets": ["browser", "server"],
  "sourceFingerprint": "...",
  "artifactFingerprint": "...",
  "deterministic": true,
  "reproducible": true
}
```

This file is intentionally excluded from the artifact fingerprint.

## Application manifests

```text
vx.routes.json          generated Router manifest
vx.capabilities.json    adapter capability proof/report
vx.bundle-analysis.json file sizes, hashes, budgets
```

Browser/asset contracts:

```text
client/vx.assets.json
client/vx.hints.json
client/vx.icons.json
client/vx.document-links.json   typed document-link registrations such as `rel="manifest"`
```

When the optional `@vx-foundation/pwa` integration is enabled for a production browser build, the current P6 contract can emit:

```text
client/manifest.webmanifest
client/vx-service-worker.js
client/vx.service-worker.json
client/vx.precache.json          P3 when enabled
client/vx.runtime-cache.json     P4 when enabled
client/vx.offline.json           P5 when offline navigation is configured
client/vx.updates.json           P6 when update lifecycle coordination is active
```

The PWA plugin registers a typed `rel="manifest"` document link and a declarative `ServiceWorkerDescriptor`; it does not emit executable worker code. After the normal browser Asset Pipeline emits `client/vx.assets.json`, P3 resolves the critical Asset Graph, P4 resolves bounded subresource runtime-cache rules, and P5 validates the exact public offline fallback against the final VX Router graph. The VX bundler then generates `/vx-service-worker.js` and records configuration/effective revisions, lifecycle evidence, script fingerprint, and active P3/P4/P5/P6 summaries in `client/vx.service-worker.json`. P6 additionally derives a scope-specific exact-cache registry and revision-gated update policy in `client/vx.updates.json`; the worker never uses automatic `clients.claim()` and cleanup is deferred whenever old, legacy, or unresponsive clients cannot prove the current revision.

Static generation can add:

```text
client/vx.static.json
```

## Private Vite manifest

`client/.vx/manifest.json` is an intermediate implementation detail. VX consumes it to recover the browser entry/critical graph and then removes it. Application tooling should use VX manifests rather than depending on that private path.
