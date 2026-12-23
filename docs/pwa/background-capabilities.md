# Background Capabilities

P9 adds **capability-gated background execution** without treating browser configuration as a portability guarantee. Background Sync and Periodic Background Sync remain optional, are disabled by default, are detected at runtime, and require an explicit foreground fallback whenever enabled.

The public runtime surface is isolated behind `createPWABackgroundController` and `onPWABackgroundEvent` from `@vx-foundation/pwa/background`.

P9 does not add a universal scheduler, hidden timer loop, generic mutation replay engine, arbitrary Service Worker JavaScript hook, or third-party background service.

## Configuration contract

The default remains:

```ts
pwa({
  background: false
})
```

One-shot Background Sync is enabled explicitly with `background.sync.enabled: true` and the required `fallback: 'foreground'`.

Periodic Background Sync is a separate capability gate with `background.periodicSync.enabled: true` and the required `fallback: 'foreground'`.

Both may be enabled together by declaring `sync` and `periodicSync` under `background`, each with `enabled: true` and `fallback: 'foreground'`.

`enabled: true` is only a project capability gate. It does **not** mean the current browser implements the API or will execute a task at a requested time.

When a capability is enabled, `fallback: 'foreground'` is mandatory. Omitting it or using another value fails configuration with `VX_PWA_BACKGROUND_FALLBACK_REQUIRED`.

Background capabilities require Service Worker ownership. Combining an enabled P9 capability with `serviceWorker: false` fails closed with `VX_PWA_BACKGROUND_REQUIRES_SERVICE_WORKER`.

## Runtime state

Create the controller where application code needs to inspect or use P9 with `const background = createPWABackgroundController()` and read its reconciled state with `await background.refresh()`.

Each capability reports a state instead of a portability promise: `unknown`, `available`, `unsupported`, or `disabled`.

`unknown` means the browser context exists but the framework has not yet reconciled the active Service Worker configuration and native capability.

`available` means all of the following are true for the current context:

1. the capability is enabled in the VX PWA descriptor;
2. an active VX Service Worker answers the framework status protocol;
3. the corresponding browser manager exists at runtime.

`unsupported` means the VX capability is configured but the current browser context does not expose the corresponding native manager, or the current context cannot provide the required Service Worker capability.

`disabled` means the active VX worker reports that the project did not enable that capability.

The snapshot exposes `background.sync` and `background.periodicSync`; each capability reports `state`, `configured`, and `supported`, while Periodic Sync also reports `permission`.

Periodic permission is normalized to `granted`, `denied`, `prompt`, or `unsupported`.

A permission value is still not a schedule guarantee. Runtime scheduling remains browser-controlled.

## Declarative task boundary

P9 intentionally does not inject application JavaScript into the generated Service Worker. A background task is a bounded declaration:

A task declaration contains only an `id` such as `'outbox'` and a same-origin `endpoint` such as `'/api/pwa/outbox'`.

The `id` must contain 1–64 safe ASCII identifier characters; reserved object-key names such as `__proto__`, `prototype`, and `constructor` are rejected. The `endpoint` must be a same-origin root-relative ASCII URL, may not contain raw spaces, a fragment, backslash, null/newline characters, `//` origin syntax, or `..` traversal segments, and is bounded in length. Non-ASCII path text must be percent-encoded by the application.

The tag stored with the native browser manager contains only the versioned task identity and endpoint. It is not an authorization credential and the backend must never trust the task ID or VX request headers as proof of identity.

Application state and queued work remain backend-owned. A typical application flow is: user action; the application persists or queues authoritative work; the application asks VX to register a background trigger; the browser runs it when supported; the VX worker POSTs the declared same-origin endpoint; and the backend authenticates, authorizes, and processes its own queue.

Do not encode secrets, bearer tokens, private form bodies, or authoritative user data into a P9 task ID or endpoint.

## One-shot Background Sync

Register a one-shot task explicitly:

```ts
const result = await background.registerSync({
  id: 'outbox',
  endpoint: '/api/pwa/outbox'
})
```

If native Background Sync is configured and feature-detected, VX registers a framework-owned tag with the browser and returns:

```text
mode: background
kind: sync
fallback: foreground
```

The framework worker listens for the native `sync` event only when the P9 Sync capability is present in the descriptor. It accepts only VX-owned task tags, validates the decoded task again, and invokes the endpoint with a bounded request:

```text
method: POST
credentials: same-origin
cache: no-store
redirect: error
Accept: application/json
```

VX adds `X-VX-PWA-Background` and `X-VX-PWA-Task` as diagnostic/routing metadata. The backend must not use either header as an authentication or authorization mechanism.

If the network request throws or returns a non-success HTTP response, the Service Worker task rejects rather than reporting success. Browser retry behavior remains browser-owned.

## Required foreground fallback

If the project enabled Sync but the current browser does not expose a usable Sync manager, `registerSync()` does not pretend registration succeeded. VX executes the same declared endpoint immediately in the foreground and returns:

```text
mode: foreground-fallback
reason: unsupported
```

If a native registration attempt exists but fails, VX executes the same foreground fallback and returns:

```text
mode: foreground-fallback
reason: registration-failed
```

A failed foreground endpoint request rejects with `NetworkError`; VX does not silently discard the work.

If the project did not enable the capability at all, `registerSync()` fails with `InvalidStateError` and does **not** execute a fallback. This distinction prevents an accidental import from bypassing the build-time capability gate.

## Periodic Background Sync

Periodic Sync is registered separately:

```ts
const result = await background.registerPeriodicSync({
  id: 'catalog-refresh',
  endpoint: '/api/pwa/catalog-refresh',
  minIntervalMs: 6 * 60 * 60 * 1000
})
```

P9 accepts `minIntervalMs` only as a browser scheduling hint. VX does not expose a claim such as “run every six hours,” does not synthesize a hidden `setInterval()`, and does not claim a deadline or exact cadence.

The current safety bounds are:

```text
minimum: 60,000 ms
maximum: 2,592,000,000 ms (30 days)
```

When native Periodic Background Sync is unavailable, denied, or registration fails, VX performs **one foreground execution** of the declared endpoint. This is a fallback for the attempted operation, not a periodic scheduler emulation.

Applications that require deterministic recurring server work should use their backend scheduler/queue infrastructure. P9 is a browser capability adapter, not a cron service.

Periodic registrations can be removed explicitly by task ID:

```ts
await background.unregisterPeriodicSync('catalog-refresh')
```

Task IDs currently registered through the VX tag namespace can be inspected with:

```ts
await background.getSyncTags()
await background.getPeriodicSyncTags()
```

These methods return application task IDs, not raw browser tags.

## Worker result observation

Open application windows may observe completed framework-owned background requests:

```ts
const stop = onPWABackgroundEvent((event) => {
  if (event.type === 'sync') {
    console.log(event.id, event.ok, event.status)
  }
})
```

The event contains only validated result metadata:

```text
type: sync | periodic-sync
id
endpoint
ok
status
```

Messages are observational. They are not trusted authorization or proof that backend state changed; the application should query its authoritative backend state when that matters.

If no window is open, the worker still performs the declared same-origin request. Broadcasting a result to a page is optional and is not required for task execution.

## Capability matrix

| Project config | Browser manager | VX state | Registration behavior |
|---|---|---|---|
| disabled | any | `disabled` after reconciliation | `InvalidStateError` |
| enabled | available | `available` | native browser registration |
| enabled | missing | `unsupported` | foreground fallback |
| enabled | registration rejects | feature was detected | foreground fallback with `registration-failed` |
| no secure Service Worker context | unavailable | `unsupported` | no background capability |

For Periodic Sync, permission and browser scheduling policy add another independent gate. `available` means the manager is present; it does not promise when an event will fire.

## Service Worker descriptor

P9 extends the framework-owned `ServiceWorkerDescriptor` with a declarative field:

```ts
background: {
  sync?: {
    fallback: 'foreground'
  },
  periodicSync?: {
    fallback: 'foreground'
  }
}
```

The Plugin Host validates and preserves this field. The bundler validates it again before generating worker code. Plugins still cannot provide executable worker source.

`vx.service-worker.json` records:

```text
background.featureDetection: runtime-required
background.fallback: foreground-required
background.sync.enabled
background.periodicSync.enabled
background.periodicSync.scheduling: browser-controlled
```

The lifecycle records `sync` and/or `periodicsync` only for capabilities included in the active descriptor.

## Foundation capability

When any P9 background capability is active, `vx.pwa.json` reports:

```text
phase: background-capabilities
capabilities.background: active
```

When P9 is not enabled on a manifest-enabled application, the capability remains `disabled` in the current implementation. P8 Push/Notifications remain independently `active` or `disabled`; enabling P9 does not implicitly enable them.

## Security model

P9 preserves the existing PWA ownership boundary:

- no arbitrary Service Worker source from a plugin;
- no cross-origin background endpoint;
- no payload or secrets embedded in the browser task declaration;
- no automatic Background Sync/Periodic Sync registration at import or page load;
- no generic mutation replay;
- no claim that browser scheduling is deterministic;
- no background capability when the PWA Service Worker is disabled;
- no new Plugin API permission or writable framework output;
- descriptor validation occurs in both Plugin Host and bundler;
- backend authentication, authorization, tenant binding, idempotency, replay protection and job persistence remain application responsibilities.

Background endpoints should be designed to be idempotent because browsers, networks, application retries and backend queues can all create repeated delivery attempts. A successful HTTP response should mean the backend safely accepted or completed the requested application-owned operation.

## What P9 does not promise

P9 does **not** promise:

- universal Background Sync support;
- universal Periodic Background Sync support;
- exact periodic timing;
- execution while a device/browser is forcibly stopped;
- infinite Service Worker lifetime;
- guaranteed retries or retry cadence;
- background execution after an application/backend session is no longer authorized;
- a generic offline form/mutation queue;
- arbitrary user code inside the framework Service Worker;
- background fetch/download support;
- OS-native background task semantics.

The invariant is deliberately narrower:

```text
configured != supported
supported != scheduled
scheduled != guaranteed
```

VX exposes the capability that actually exists, keeps an explicit foreground path, and leaves authoritative work ownership with the application.
