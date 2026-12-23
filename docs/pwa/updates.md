# Updates

Service Worker replacement is revision-gated and multi-tab-aware. Activation policy is separated from stale-cache cleanup.

## Update lifecycle

P6 makes Service Worker updates an explicit VX contract instead of relying on unconditional `skipWaiting()` or broad cache deletion.

### Configuration

P6 is enabled whenever Service Worker ownership is enabled unless the project opts out:

```ts
pwa({
  updates: {
    strategy: 'prompt',
    coordinationTimeoutMs: 1500
  }
})
```

Supported strategies are:

```text
prompt
automatic-safe
on-reload
manual
```

`prompt` is the default.

Set `updates: false` to keep the P5 lifecycle and preserve old-revision caches without P6 cleanup coordination.

### Waiting-worker contract

A new worker may enter `registration.waiting`. VX reads the waiting worker status through a `MessageChannel` and uses the **effective SHA-256 revision** returned by the worker.

Activation is revision-gated:

```text
waiting worker
    ↓ status
exact revision
    ↓
activate-update + same revision
    ↓
skipWaiting()
```

A stale or mismatched revision is rejected. P6 never treats a configuration revision or guessed build number as authorization to activate a different waiting worker.

### No `clients.claim()`

P6 does not call `clients.claim()` automatically.

This matters because activating a new worker must not silently replace the controller of already-open application pages. Existing pages continue their current session; newly controlled documents use the new active worker according to the browser Service Worker lifecycle.

### Client events

The production registration bridge reports lifecycle state through browser events:

```text
vx:pwa:update-state
vx:pwa:update-ready
vx:pwa:update-activating
vx:pwa:update-activated
vx:pwa:update-rejected
vx:pwa:update-failed
vx:pwa:update-cleanup
```

P6 also accepts two explicit application requests:

```text
vx:pwa:check-update
vx:pwa:activate-update
```

`vx:pwa:activate-update` must carry the exact waiting SHA-256 revision.

The optional client API exposes typed helpers:

```ts
import {
  checkPWAUpdate,
  activatePWAUpdate,
  onPWAUpdate
} from '@vx-foundation/pwa/client'
```

### Recovery

Precache/offline install remains fail-closed. If the new worker cannot install or activate, the browser retains the previous active registration instead of VX forcing a broken revision into service.

Cleanup failure is deliberately different: it does **not** invalidate the newly active worker. VX preserves stale caches and reports a cleanup failure, because retaining data is safer than deleting unproven cache ownership.

### Typed build descriptor

The P6 plugin-to-bundler boundary is represented by `ServiceWorkerUpdateDescriptor`. It carries only the normalized update strategy and coordination timeout into the framework-owned Service Worker compiler. Application code never supplies executable Service Worker source through this descriptor.

## Strategies and multi-tab coordination

P6 coordinates activation policy separately from stale-cache cleanup. An update may activate while older documents remain open, but old cache revisions are not removed until every relevant client can prove it is using the current worker revision.

### `prompt`

```ts
pwa({ updates: { strategy: 'prompt' } })
```

VX reports `vx:pwa:update-ready` and waits for the application to decide when to activate the exact waiting revision. There is no built-in modal or browser `confirm()` call.

### `on-reload`

```ts
pwa({ updates: { strategy: 'on-reload' } })
```

VX waits for a real `pagehide` that is not a back/forward-cache transition, then sends the exact waiting revision to the worker. This avoids changing controller ownership in the middle of the current page session.

### `automatic-safe`

```ts
pwa({ updates: { strategy: 'automatic-safe' } })
```

VX may send the exact waiting revision immediately. This does **not** call `clients.claim()` and therefore does not forcibly replace existing page controllers. Stale cache cleanup remains separately guarded by multi-tab revision probes.

### `manual`

```ts
pwa({ updates: { strategy: 'manual' } })
```

VX records update state but performs no policy-driven activation. The application can call `checkPWAUpdate()` and `activatePWAUpdate(revision)` explicitly.

### Coordinated cleanup

Every P6 worker has a scope-specific framework-owned registry cache:

```text
vx-update-registry-<scope fingerprint>
```

The registry records only exact cache names that a P6 worker for that scope declared as current. P6 does not scan Cache Storage by prefix and does not delete unknown caches.

Cleanup works as follows:

```text
new worker active
      ↓
register current revision + exact cache names
      ↓
cleanup request
      ↓
probe every in-scope window client
      ↓
all clients respond with current effective revision?
   ┌──┴──┐
  yes    no / timeout / old revision
   │      │
   ▼      ▼
delete   defer cleanup
only     preserve all stale caches
registered
stale cache names
```

`coordinationTimeoutMs` bounds the probe. Unknown or legacy clients are treated as unsafe, not as approval.

### First P6 deployment

P3/P4/P5 cache revisions created before P6 were not registered in the P6 scope registry. P6 deliberately **preserves** those unregistered caches rather than guessing ownership from names such as `vx-precache-*`.

This is intentional. Blind prefix deletion could affect another VX application on the same origin. Storage migration and deeper quota governance remain part of the later Security & Storage Governance phase.

### Cleanup evidence

The framework-owned build artifact is:

```text
client/vx.updates.json
```

It records:

```text
strategy
coordinationTimeoutMs
registryCacheName
currentCaches
activation: revision-gated
clientsClaim: false
cleanup.mode: coordinated-exact-registry
cleanup.unknownClients: defer
cleanup.unregisteredCaches: preserve
recovery policy
```
