# DevTools security, privacy, and production isolation

DevTools observes application/framework state, which makes data minimization and production isolation part of its architecture rather than optional polish.

## Payload sanitization

`DevtoolsBridge.emit()` sanitizes event payloads before they are stored, transported, or sent to subscribers.

Current rules include:

- recursion deeper than six levels becomes `[truncated]`;
- functions become descriptive function strings;
- DOM Nodes become descriptive node-name strings;
- arrays are limited to their first 100 entries;
- keys matching `password`, `secret`, `token`, `cookie`, or `authorization` are replaced with `[redacted]` case-insensitively;
- objects that cannot be inspected safely become `[uninspectable object]`.

`DevtoolsStore` also redacts retained timeline payloads for secret-like keys.

This is defense in depth for accidental exposure. Developers should still avoid intentionally publishing secrets as debugging metadata.

## Development endpoints

The browser manifest endpoint is development-only, same-origin, and intended to expose bounded project-relative metadata rather than arbitrary files.

Render Fabric uses a separate bounded server-owned development endpoint. Its client disables polling quietly after `403` or `404`.

Neither endpoint should be treated as a browser-to-filesystem API.

## PWA inspection boundary

The PWA inspector reads existing same-origin artifacts and asks the framework-owned Service Worker for the bounded `devtools-inspect` metadata snapshot. The worker rejects message sources outside its active same-origin scope. It never returns response bodies, cookies, `Authorization` values, Push endpoints/keys, or private cached payloads. Push is reduced to configured/subscription-presence state and Notifications permission is read without calling `requestPermission()`.

The worker enumerates `caches.keys()` before opening managed caches, so observation does not create an empty cache. The inspection message cannot invoke update, purge, cache writes/deletes, install, background registration, Push subscription changes, or application mutations.

## CSSOM and browser boundaries

The Visual inspector catches browser exceptions when reading inaccessible stylesheets and skips those sheets. It does not attempt to defeat same-origin restrictions.

The window transport checks that received messages originate from the same `window` and expected channel; it sends using `window.location.origin`.

## Production isolation

The strongest production rule is implemented at browser-entry generation time:

```text
Vite command = serve
        ↓
generate DevTools setup

Vite command = build
        ↓
do not generate DevTools setup
```

Production code should therefore contain no static DevTools import and no generated development setup.

The production boundary covers:

- `@vx-foundation/devtools` overlay import;
- global DevTools bridge installation;
- floating/Shadow DOM overlay;
- development manifest client;
- HMR DevTools listeners;
- development hydration timing publication.

## Framework rule

Application execution cannot depend on DevTools. `emitDevtoolsEvent()` in runtime-facing helpers is expected to be harmless when no compatible bridge is installed.
