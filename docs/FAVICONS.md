# Favicons and application icons

VX treats the configured public directory as the canonical source for browser and home-screen icons. The default directory is `public/`. Favicon discovery is convention-first, requires no JavaScript, and applies to development, SSR, static generation, preview, and deployment adapters.

The complete asset-system manual lives under [`docs/assets/`](assets/README.md). For favicon architecture, professional multi-format sets, quality gates, customization, production hashing, and current framework limits, start with [`docs/assets/favicon-overview.md`](assets/favicon-overview.md) and [`docs/assets/favicon-professional-sets.md`](assets/favicon-professional-sets.md).

## Automatic discovery

With no `favicon` configuration, VX discovers these files when they exist:

- `public/favicon.svg`
- `public/favicon.ico`
- `public/favicon.png`
- `public/favicon-32x32.png`, `public/favicon-192x192.png`, or another `favicon-WxH.png` raster size
- `public/apple-touch-icon.png`

The files are optional. A project without favicon files remains valid.

VX emits explicit `type` and `sizes` metadata. SVG icons use `sizes="any"`; PNG dimensions are read from the image header; ICO dimensions are read from the icon directory. Compatibility candidates are emitted before the scalable SVG candidate so the scalable primary remains the final equally suitable browser candidate.

## Quality and performance gates

The favicon pipeline fails early when an icon would create an avoidable quality or delivery problem:

- SVG favicons must contain a `viewBox` so they remain scalable across device pixel densities.
- PNG favicons must be square and at least 32×32.
- A sized PNG filename must match the actual image dimensions.
- ICO files must contain a valid icon directory and at least one 32×32 or larger image.
- `apple-touch-icon.png` must be square and at least 180×180.
- Each icon has a 512 KiB build-time budget.
- Symbolic links are rejected for favicon sources.
- Configured paths must remain inside the public directory.

VX does not preload favicons. They remain browser-selected metadata rather than competing with render-critical resources.

## Recommended setup

For a compact, scalable primary icon with a legacy compatibility fallback:

```text
public/
├─ favicon.svg
├─ favicon.ico
└─ apple-touch-icon.png
```

A PNG-only application can provide several exact raster sizes:

```text
public/
├─ favicon-32x32.png
├─ favicon-192x192.png
└─ apple-touch-icon.png
```

## Customizing the favicon

All configured paths are relative to `public/`, or to the directory selected by `build.assets.publicDir`.

Use one explicit primary icon:

```ts
import { defineConfig } from '@vx-foundation/core';

export default defineConfig({
  favicon: 'brand/mark.svg'
});
```

Use an explicit primary, compatibility fallback, and home-screen icon:

```ts
import { defineConfig } from '@vx-foundation/core';

export default defineConfig({
  favicon: {
    source: 'brand/mark.svg',
    fallback: 'brand/favicon.ico',
    appleTouchIcon: 'brand/apple-touch-icon.png'
  }
});
```

Disable compatibility fallback while keeping the primary icon:

```ts
export default defineConfig({
  favicon: {
    source: 'favicon.svg',
    fallback: false
  }
});
```

Disable all automatic favicon output:

```ts
export default defineConfig({
  favicon: false
});
```

## Production behavior

The asset pipeline owns favicon publication. In development VX uses stable public URLs. In production, when the asset mode emits immutable files, favicon links are resolved through `vx.assets.json` and use the immutable content-hashed output. The resolved icon set is recorded in `client/vx.icons.json`, then deployment adapters pass that metadata to the server document renderer.

This keeps icon behavior identical for hydrated pages and `hydration: none` pages: favicon metadata is emitted by the document layer and never depends on client-side runtime execution.
