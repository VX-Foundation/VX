# Browser build

The browser target uses Vite with:

```text
input               virtual:vx-browser-app
output              dist/client
ECMAScript target   es2022
production minifier esbuild
Vite publicDir      disabled
CSS code splitting  disabled
```

File naming is content-hashed:

```text
assets/vx-client-[hash].js
assets/[name]-[hash].js
assets/[name]-[hash][extname]
```

## Why `publicDir: false`

VX deliberately disables Vite's automatic public-directory copy during production. After the browser graph is built, the VX asset pipeline owns public assets, Design System assets, integrity, responsive variants, and public manifests deterministically.

## Why CSS is consolidated

`cssCodeSplit: false` is intentional. A route with `hydration: none` cannot wait for a lazy browser route chunk to discover its Visual CSS. VX therefore keeps one deterministic application stylesheet available to server/static document rendering.

This does **not** disable route-level JavaScript splitting. Router-generated pages/layouts/loaders/boundaries use dynamic imports and can still become lazy JS chunks.

## Browser graph manifest

Vite writes a private `.vx/manifest.json`. VX consumes it to identify the hashed client entry and recursively collect the static critical graph, then removes the private manifest directory.
