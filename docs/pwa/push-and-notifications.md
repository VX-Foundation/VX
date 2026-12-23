# Push and Notifications

P8 adds **optional, independent** Push API and persistent Notifications API contracts. Neither capability is enabled by default, neither asks for permission during package initialization, and VX does not become a push delivery service.

The package exposes two explicit submodules:

```ts
import {
  createPWAPushController,
  parsePWAPushSubscriptionRecord,
  reconcilePWAPushSubscriptions
} from '@vx-foundation/pwa/push'

import {
  createPWANotificationsController,
  createPWAPushNotificationEnvelope,
  serializePWAPushNotificationEnvelope
} from '@vx-foundation/pwa/notifications'
```

## Activation

P8 is opt-in in the PWA configuration:

```ts
pwa({
  push: true,
  notifications: true
})
```

The defaults remain:

```text
push: false
notifications: false
```

Both require VX Service Worker ownership. `serviceWorker: false` combined with either opt-in fails closed with `VX_PWA_PUSH_REQUIRES_SERVICE_WORKER` or `VX_PWA_NOTIFICATIONS_REQUIRE_SERVICE_WORKER`.

`push: true` and `notifications: true` are independent switches:

- Push alone provides subscription/lifecycle contracts and receives framework worker push events, but VX does not invent notification UI.
- Notifications alone provides explicit permission and persistent `showNotification()` presentation through the active Service Worker.
- When both are enabled, a Push payload that matches the strict `vx.pwa.push-notification` envelope may be presented by the framework worker.

Enabling either switch **does not** subscribe the user, request notification permission, contact an application backend, persist a subscription, or send a push message.

## Push client contract

Create a controller only where the application wants push capability:

```ts
import { createPWAPushController } from '@vx-foundation/pwa/push'

const push = createPWAPushController()

await push.refresh()

push.supported
push.permission
push.subscription
push.endpoint
push.expirationTime
push.expired
push.rotation
```

`permission` is one of:

```text
granted
prompt
denied
unsupported
```

`rotation` is one of:

```text
none
created
rotated
expired
removed
```

The controller never calls `subscribe()` during construction or `refresh()`. A subscription is created only after application code explicitly calls:

```ts
const subscription = await push.subscribe({
  applicationServerKey: PUBLIC_APPLICATION_SERVER_KEY
})
```

P8 accepts a base64url public application-server key or `Uint8Array`. VX intentionally requests only `userVisibleOnly: true` subscriptions. Changing the application-server key is not silently destructive: when an existing subscription is visibly bound to another key, VX returns `InvalidStateError`; application code must deliberately unsubscribe and establish the replacement.

## Subscription record for the application backend

`PWAPushSubscriptionRecord` is the portable boundary between browser code and the application's backend:

```text
schema: vx.pwa.push-subscription
version: 1
id: sha256:<endpoint + key material>
endpoint
expirationTime
expired
keys.p256dh
keys.auth
options.userVisibleOnly
options.applicationServerKey
```

The record is validated before server persistence:

```ts
import {
  parsePWAPushSubscriptionRecord,
  serializePWAPushSubscriptionRecord
} from '@vx-foundation/pwa/push'

const record = parsePWAPushSubscriptionRecord(requestBody)
await subscriptions.save(record)
```

Validation requires a bounded HTTPS endpoint, exact schema/version, valid base64url key fields, `userVisibleOnly: true`, a finite expiration timestamp when present, and an `id` that matches the endpoint/key material. The backend remains responsible for authentication, authorization, ownership binding, database persistence, retention, and tenant isolation.

VX provides **no** `sendPush()` API, push-provider account, private application-server key storage, VAPID signing service, notification campaign scheduler, or subscription database.

## Rotation, expiration, and unsubscribe

Push subscriptions are not treated as permanent identities. The server helper compares an already-persisted record with the newest browser record:

```ts
const previous = await subscriptions.findForDevice(deviceId)
const current = parsePWAPushSubscriptionRecord(requestBody)

const change = reconcilePWAPushSubscriptions(previous, current)

await subscriptions.save(change.current)
for (const id of change.retire) await subscriptions.retire(id)
```

The reconciliation result distinguishes `created`, `rotated`, `expired`, `removed`, and `none`. Persist the new record before retiring an old record so a backend transaction can remain fail-safe.

`expirationTime` is preserved when the browser exposes it. `expired` is recomputed from the supplied time when a record is parsed; an untrusted client cannot force a stale `expired: false` value to remain trusted.

Explicit removal is application-controlled:

```ts
await push.unsubscribe()
```

VX does not automatically unsubscribe users because a route changes, a notification is dismissed, or an update is installed.

## `pushsubscriptionchange`

The framework-owned Service Worker listens for `pushsubscriptionchange` only when Push is enabled. The worker forwards a **non-authoritative hint** containing bounded endpoint/expiration information to open VX windows.

```ts
import { onPWAPushEvent } from '@vx-foundation/pwa/push'

const stop = onPWAPushEvent((event) => {
  if (event.type === 'subscription-change') {
    // Re-read the authoritative browser subscription and reconcile with the backend.
    void push.refresh()
  }
})
```

The worker hint is deliberately not accepted as a `PWAPushSubscriptionRecord`: it may not contain the complete cryptographic key material or a VX record fingerprint. The authoritative workflow is always `getSubscription()` -> VX snapshot/validation -> authenticated application backend reconciliation.

If no application window is open when the browser changes a subscription, no hidden VX network request is invented. On the next application session, the app should call `refresh()` and synchronize the current record with its backend; server reconciliation detects a changed record ID.

## Notifications permission

Notifications have their own controller:

```ts
import { createPWANotificationsController } from '@vx-foundation/pwa/notifications'

const notifications = createPWANotificationsController()

notifications.supported
notifications.permission
```

Permission UI is application-explicit:

```ts
Button("Enable notifications") {
  click => notifications.requestPermission()
}
```

The controller never calls `Notification.requestPermission()` during import, construction, page load, Service Worker installation, Push subscription refresh, or Push receipt.

`permission` is one of:

```text
default
granted
denied
unsupported
```

Applications should ask from a user-understandable interaction and should not repeatedly pressure a user after `denied`.

## Persistent notification presentation

With permission already granted, the application may explicitly ask the active Service Worker to show a persistent notification:

```ts
await notifications.show('Build complete', {
  body: 'Your deployment is ready.',
  tag: 'deploy-42',
  navigate: '/deployments/42'
})
```

P8 validates text bounds, same-origin root-relative `image`/`icon`/`badge` paths, same-origin navigation targets, timestamps, boolean options, vibration bounds, action count, duplicate/reserved action names, `renotify`/`tag`, `silent`/`vibrate`, and JSON-serializable bounded `data`.

Notification click/close events are normalized back to application windows through `onPWANotificationEvent()`. Navigation targets are restricted to same-origin root-relative paths; the worker never follows an arbitrary absolute URL supplied by a push payload.

## Push-to-notification envelope

The application backend can use the server-safe envelope helper when Push and Notifications are both enabled:

```ts
const payload = serializePWAPushNotificationEnvelope(
  createPWAPushNotificationEnvelope('New message', {
    body: 'Open your inbox',
    tag: 'inbox',
    navigate: '/inbox',
    actions: [
      { action: 'open', title: 'Open', navigate: '/inbox' }
    ]
  })
)
```

The application's backend then sends that string using **its own** Web Push implementation/provider. VX does not perform delivery.

The framework worker automatically presents only payloads with:

```text
schema: vx.pwa.push-notification
version: 1
notification.title
notification.options
```

The envelope is parsed with the same bounded field model used by the public Notifications module. Unknown notification option keys, unsafe paths, invalid actions, invalid vibration, or an envelope beyond `notifications.maxPushPayloadBytes` are rejected instead of being forwarded to `showNotification()`.

Configuration example:

```ts
pwa({
  push: { mode: 'user-visible' },
  notifications: {
    maxPushPayloadBytes: 16 * 1024
  }
})
```

`maxPushPayloadBytes` is bounded to 1 KiB..64 KiB. When it differs from the 16 KiB default, pass the same number to the backend helper as `serializePWAPushNotificationEnvelope(envelope, { maxBytes })` so the backend refuses exactly what the worker would refuse. The worker separately caps raw push text forwarded to open application windows at 64 KiB.

## Service Worker ownership

P8 preserves the existing VX zero-arbitrary-code boundary. The PWA plugin registers only declarative fields on `ServiceWorkerDescriptor`:

```text
push.mode
notifications.maxPushPayloadBytes
```

The bundler validates those fields and generates the `push`, `pushsubscriptionchange`, `notificationclick`, and `notificationclose` listeners. Plugin/application configuration does not inject JavaScript source into the worker.

`vx.service-worker.json` records P8 evidence including:

```text
push.transport: application-server-owned
push.sendsPush: false
notifications.permissionPrompt: application-explicit-only
lifecycle.push
lifecycle.notifications
```

P8 adds no new plugin permission and no plugin-owned output path.

## Security boundary

P8 intentionally does not solve backend Web Push security for the application. A production backend must still authenticate subscription writes, bind each subscription to the correct principal/device/tenant, protect private application-server keys, rate-limit delivery, enforce authorization for notification content, handle provider failures, and remove invalid/expired endpoints.

Do not treat a Push endpoint as a user identity or authorization credential. Do not place backend private keys in browser code, `vx.config`, the generated manifest, the subscription record, or notification data.

## Capability matrix

Once P8 is available in the installed package, the PWA foundation reports Push and Notifications as `disabled` by default. An enabled submodule becomes `active` independently:

```text
push:false, notifications:false -> push disabled / notifications disabled
push:true,  notifications:false -> push active   / notifications disabled
push:false, notifications:true  -> push disabled / notifications active
push:true,  notifications:true  -> push active   / notifications active
```

When either capability is active, `vx.pwa.json` reports `phase: "push-notifications"`. With both disabled, the phase remains `installation-ux` and the P7 installability contract remains active.

## Still outside P8

P8 does not add background sync/periodic sync, generic offline mutation replay, notification analytics, campaign management, push sending, application database adapters, storage quota governance, or advanced platform capabilities. Those require their own contracts and permission/lifecycle analysis.
