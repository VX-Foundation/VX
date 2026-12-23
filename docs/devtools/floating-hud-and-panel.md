# Floating HUD and inspector panel

The browser DevTools interface is mounted by `mountDevtoolsOverlay()` and consists of a compact floating indicator plus an integrated tabbed panel.

## DOM isolation

VX creates a host:

```text
#vx-devtools-root
```

with:

```text
data-vx-devtools="true"
```

and attaches an **open Shadow DOM**. Overlay CSS is inserted inside that shadow root.

This prevents ordinary application selectors such as `button`, `div`, or `*` from restyling DevTools and prevents DevTools selectors from leaking into the application document.

## Tabs

The public `DevtoolsTab` set is:

```text
overview
components
reactivity
data
route
seo
hydration
visual
a11y
bundle
problems
```

The UI labels are Overview, Components, Reactivity, Data, Route, SEO, Hydration, Visual, A11y, Bundle, and Problems.

## Overlay lifecycle

`mountDevtoolsOverlay()` returns:

```ts
interface DevtoolsOverlay {
  open(tab?: DevtoolsTab): void
  close(): void
  toggle(): void
  refresh(): Promise<void>
  dispose(): void
}
```

`dispose()` removes bridge subscriptions, MutationObserver activity, runtime-error listeners, rejected-promise listeners, keyboard listeners, picker listeners, and the host node.

## DOM changes

The overlay watches the document for changes to compiler/runtime markers relevant to inspection:

```text
data-vx-source
data-vx-widget
data-vx-role
data-vx-layout
data-vx-state
```

The observer requests a UI refresh rather than changing application behavior.

## Runtime failures

The browser overlay observes:

- `window.error`;
- `unhandledrejection`.

It turns them into structured `diagnostic` error events in the bridge. This gives the Problems tab a unified source instead of relying only on console output.

## Status calculation

The floating indicator combines:

- DevTools diagnostic error events;
- error-level accessibility quick-audit issues;
- the most recent build event.

Warnings that are not error-level do not become an error count solely because they exist.

### PWA

The PWA tab is an observational view over the existing Service Worker/PWA state. It shows status/version/scope, manifest/precache/runtime cache, network/update/storage, optional capabilities, P10 diagnostics, and `Why cached?` provenance. In normal `vx dev` the worker can legitimately be `not-registered`; the panel does not register one as a side effect of inspection.
