# SSR, hydration, and output

Canonical widgets lower through separate client and server code paths that share generated native-element/default metadata.

Client output:

```text
widget AST -> native element -> markWidget -> properties/events/Visual intent
```

Server output:

```text
widget AST -> native element -> server attributes/defaults -> renderElement
```

Both preserve `data-vx-widget` identity and source metadata. SSR escapes/validates output and runs URL sanitization/server defaults.

Static pages and `hydration: none` still render widget HTML and Visual/static stylesheet output. Hydration is required only for client-owned state/events/lifecycle; it is not required for the basic widget markup or styling contract.

Keep server and client inputs deterministic to avoid hydration drift.
