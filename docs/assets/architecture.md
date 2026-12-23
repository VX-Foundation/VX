# Asset architecture

VX deliberately owns the production asset step instead of relying on a deployment adapter to infer application files.

## Browser build

The browser build uses Vite with `publicDir: false`. Compiler/browser output is emitted first. VX then runs the asset pipeline over `dist/client`, copies governed public files, brings in verified Design System assets, creates responsive variants, and collects the complete output into manifests.

```text
browser compiler/bundler
       │
       ▼
dist/client initial output
       │
       ├─ copy public files
       ├─ copy verified Design System assets
       ├─ generate responsive image variants
       ├─ inspect output metadata
       ├─ compute content hashes + SRI
       └─ generate resource hints
               │
               ▼
      deterministic client directory
```

## Development

Development is intentionally different: Vite serves the configured `publicDir` directly. VX still resolves site icons through the same favicon resolver so SSR documents and `hydration: none` pages receive icon metadata without client JavaScript.

## Deployment bootstrap

Production adapters read `vx.assets.json`, `vx.hints.json`, and `vx.icons.json`. CSS asset integrity, the client-entry integrity, icon records, and entry resource hints can therefore be forwarded into the server document without rescanning the filesystem heuristically.
