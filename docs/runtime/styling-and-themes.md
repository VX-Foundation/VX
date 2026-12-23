# Low-level styling and themes

`scopeCss`, `createCssModule`, `installStyleChunk`, `extractStyles`, `eliminateDeadStyles`, `splitStyleChunks`, and `serializeKeyframes` are low-level runtime styling helpers. They do not replace the native Visual language or production bundler CSS pipeline.

`StyleLayer` currently supports `reset`, `tokens`, `base`, `components`, `utilities`, and `overrides`. `installStyleChunk()` reference-counts a style id per Document/ShadowRoot and accepts an optional CSP nonce.

The runtime `defineTheme()` / `installTheme()` API is a lightweight compatibility helper. It writes `--vx-theme-*` custom properties and `data-vx-theme` markers. The canonical VX Design System IR and provider pipeline is documented separately under Design Systems.
