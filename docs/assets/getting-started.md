# Getting started with assets

A VX application uses `public/` by default for files that should be addressable from the web root.

```text
my-app/
├─ public/
│  ├─ favicon.svg
│  ├─ robots.txt
│  ├─ fonts/
│  │  └─ brand.woff2
│  └─ images/
│     └─ hero.png
├─ src/
└─ vx.config.ts
```

In development, the configured public directory is mounted through the VX/Vite dev server. During production builds, VX disables Vite's own public copy for the browser build and runs its deterministic asset pipeline instead.

## Defaults

```ts
export default defineConfig({
  build: {
    assets: {
      publicDir: 'public',
      publicAssetMode: 'both',
      inlineLimitBytes: 4096,
      integrity: 'sha384',
      preload: true,
      prefetch: false,
      optimize: true
    }
  }
});
```

These values are the current normalized defaults.

## When to use `public/`

Use it for stable application files such as icons, downloadable documents, fonts referenced by static CSS, media files, `robots.txt`, or other files that should keep a URL independent of a JavaScript import.

Use normal module imports when a file belongs to a browser module graph and should participate directly in bundler dependency analysis.
