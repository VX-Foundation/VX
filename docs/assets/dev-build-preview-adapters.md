# Assets across dev, build, preview, and adapters

## `vx dev`

The dev server mounts the configured public directory through Vite. Favicon document metadata is resolved server-side and icon changes trigger a full document reload.

## `vx build`

The browser build disables Vite public copying, then VX runs its deterministic asset pipeline and writes `vx.assets.json`, `vx.hints.json`, and `vx.icons.json`.

## `vx preview`

Preview serves built output. It consumes the production artifact rather than rerunning public discovery as a development-only shortcut.

## Deployment adapters

Adapters can read deployment bootstrap records instead of re-deriving CSS, entry integrity, icons, and resource hints. Static output carries the emitted files directly; server adapters serve `dist/client` through their platform/static-file integration.
