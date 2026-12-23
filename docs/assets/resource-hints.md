# Resource hints

The asset pipeline writes `vx.hints.json` with `entry` and `deferred` hint groups.

## Entry hints

When `assets.preload` is enabled, only assets proven critical by the browser entry graph are emitted as entry hints.

- scripts use `modulepreload`;
- CSS, fonts, images, video, audio, workers and WASM use the appropriate preload form when selected;
- fonts receive `crossorigin="anonymous"`;
- MIME type and SRI are included when known.

## Deferred hints

When `assets.prefetch` is enabled, deferred script, worker, WASM, and image records may receive `prefetch` hints.

`assets.preload` and `assets.prefetch` are build-asset policies. They are separate from Router `preload` policies such as `intent`, `visible`, and `eager`.

Favicons are intentionally not preloaded by the site-icon subsystem.
