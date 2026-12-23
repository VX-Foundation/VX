# Installation UX

P7 makes installation **application-controlled**. `@vx-foundation/pwa` never renders its own install banner, toast, modal, or browser prompt. It exposes browser capability/state and a single explicit installation action; the application decides whether, where, and when to present an install control.

## Client API

```ts
import {
  pwa,
  onPWAInstallability,
  createPWAInstallController
} from '@vx-foundation/pwa/client'
```

The normal application surface is the singleton `pwa` controller:

```ts
pwa.state
pwa.installable
pwa.installed
pwa.standalone
pwa.unsupported
pwa.snapshot()
pwa.install()
pwa.subscribe(listener)
pwa.refresh()
```

The boolean getters are backed by the VX reactive runtime. A reactive VX view that reads `pwa.installable`, `pwa.installed`, `pwa.standalone`, or `pwa.unsupported` tracks subsequent state changes without requiring the application to mirror those booleans manually.

## State contract

`PWAInstallState` has exactly four values:

| State | Meaning |
|---|---|
| `installable` | The browser supplied a still-usable programmatic install prompt and VX has retained it for application-controlled use. |
| `installed` | Installation was observed in the current session through an accepted browser prompt or `appinstalled`. |
| `standalone` | The current context is running in standalone display mode. `installed` is also `true`. |
| `unsupported` | VX has no programmatic browser install prompt that it can invoke now. This does **not** claim that manual browser installation is impossible. |

The snapshot also exposes the four booleans directly:

```ts
interface PWAInstallSnapshot {
  state: 'installable' | 'installed' | 'standalone' | 'unsupported'
  installable: boolean
  installed: boolean
  standalone: boolean
  unsupported: boolean
}
```

`unsupported` is deliberately narrow. Safari/iOS and other browsers may provide browser-owned installation flows without exposing the non-standard `beforeinstallprompt` API. VX does not manufacture an equivalent API and does not tell the application that those manual flows do not exist.

## Application-owned install button

A VX application can choose its own UX:

```vx
Button("Install app") {
  disabled: !pwa.installable
  click => pwa.install()
}
```

VX does not create that button and does not decide when it should be visible. An application may hide it, place it in settings, show it after onboarding, or omit installation UI completely.

Call `pwa.install()` directly from a user interaction. Browser install prompts are subject to user-activation rules; delayed or background invocation can be rejected by the browser.

## No automatic prompt

When the browser emits `beforeinstallprompt`, P7 does two things only:

1. calls `preventDefault()` to keep installation UX under application control;
2. retains the one-shot browser prompt and changes state to `installable`.

It does **not** call `prompt()` at that point.

The retained prompt is consumed only by:

```ts
await pwa.install()
```

The controller clears the retained prompt before invoking it so repeated clicks cannot replay the same one-shot event.

## Install result

`pwa.install()` resolves to a structured result instead of pretending every browser supports the same installation API:

```ts
type PWAInstallOutcome =
  | 'accepted'
  | 'dismissed'
  | 'prompted'
  | 'already-installed'
  | 'unsupported'
  | 'failed'
```

- `accepted` — the browser reported that the user accepted the prompt; P7 records `installed` for the current session.
- `dismissed` — the browser reported dismissal; the consumed prompt is not replayed.
- `prompted` — browser UI was invoked but the browser did not expose a recognizable final choice.
- `already-installed` — the current controller already has `installed` or `standalone` state.
- `unsupported` — no callable deferred browser prompt exists.
- `failed` — browser prompt invocation threw or was rejected; `reason` contains a stable error name such as `NotAllowedError` when one is available.

A browser-reported `platform` string is forwarded only when the browser supplies one.

## Installed versus standalone

P7 avoids a common false claim: there is no universal browser API that reliably answers "is this PWA installed?" for every normal browser tab.

VX therefore does not store a permanent `localStorage` installed flag. Such a flag could become stale after uninstall and would misrepresent browser state.

P7 marks `installed` when installation is observed in the current session. It marks `standalone` when either:

```text
matchMedia('(display-mode: standalone)').matches === true
```

or the legacy iOS standalone signal is true:

```text
navigator.standalone === true
```

A standalone context also reports `installed: true`.

## Reactive subscription

Applications that prefer explicit callbacks can subscribe:

```ts
const stop = onPWAInstallability((snapshot) => {
  console.log(snapshot.state)
})

// later
stop()
```

`subscribe()` immediately receives the current immutable snapshot and then receives state changes. `refresh()` re-evaluates standalone state without guessing installation in a regular browser tab.

`createPWAInstallController()` exists for explicitly scoped consumers and testing. Such controllers expose `dispose()` to remove their browser listeners. The package singleton is intended to live for the browser application lifetime.

## Browser events normalized by P7

P7 listens only to browser lifecycle signals relevant to installation:

```text
beforeinstallprompt
appinstalled
(display-mode: standalone) change
navigator.standalone
```

`beforeinstallprompt` is a browser-specific capability and is not treated as a Web-standard promise across all engines. If it is absent, VX leaves `installable` false and `pwa.install()` returns `unsupported` rather than attempting a hidden fallback.

## SSR and non-browser execution

The client module is safe to evaluate without `window`. A server/non-browser controller has:

```text
state        unsupported
installable  false
installed    false
standalone   false
unsupported  true
```

Calling `install()` in that environment returns an `unsupported` result. No DOM or install API is synthesized.

## Build capability versus runtime state

P7 changes the PWA foundation capability to `installability: "active"` and, whenever the Manifest exists, reports `phase: "installation-ux"`. Earlier build-owned capabilities may still be individually disabled in the capability matrix.

`installability: "active"` means the installed package version exposes the P7 client contract. It does **not** mean the current browser has emitted `beforeinstallprompt`.

P7 emits no `vx.installability.json` file, changes no Service Worker policy, and requires no new plugin permission. The existing Manifest and browser lifecycle remain the source of installability eligibility.

## `serviceWorker: false`

The P7 client API still exists when a project keeps Manifest/Icons but configures:

```ts
pwa({ serviceWorker: false })
```

VX does not infer that this makes the application installable or non-installable. Browser eligibility rules remain browser-owned, and `pwa.installable` becomes true only if the browser actually provides a prompt.

## UX and security guarantees

P7 guarantees that VX itself does not:

- display an unsolicited installation banner;
- call a retained prompt automatically;
- call `prompt()` from a timer, page load, Service Worker event, or update event;
- emulate missing install APIs with fake success;
- persist a guessed installation state across sessions;
- expand plugin output permissions;
- grant the PWA integration arbitrary executable Service Worker source.

The application owns presentation. The browser owns final eligibility, prompt rendering, user consent, and installation.

## Phase boundary

P7 itself remains limited to installability and installation interaction. P8 now adds Push/Notifications in separate optional submodules; background capabilities, storage quota/eviction governance, and advanced platform APIs remain later phases.
