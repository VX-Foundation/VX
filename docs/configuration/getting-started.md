# Getting started with `vx.config.ts`

A new VX application normally contains a root-level `vx.config.ts`. Use `defineConfig()` from `@vx-foundation/core` for editor autocomplete and TypeScript checking.

```ts
import { defineConfig } from '@vx-foundation/core';

export default defineConfig({
  adapter: 'node',
  styles: { mode: 'static' },
  build: {
    targets: ['browser', 'server'],
    incremental: true,
    deterministic: true
  }
});
```

`defineConfig()` returns the object unchanged. It does not itself normalize values or execute validation. Normalization happens when VX calls `loadConfig(root)`, and build validation happens when the normalized project configuration enters the bundler.

## Configuration is optional

If no supported configuration file exists, `loadConfig()` still returns a working configuration using framework defaults: `src`, `dist`, Node adapter, development port 4000, static-style mode, an empty integration list, normalized SEO defaults, and an empty experimental map.

## Application-level versus route-level

Do not move every VX option into `vx.config.ts`. Examples:

- routing policies such as render/hydration/cache belong in route configuration;
- title and description for one page belong in `#meta`;
- component-local styles belong in Visual roles;
- global CSS files belong in `styles.files`;
- provider/trust rules for an external design system belong in the design-system fields of this file.

## Minimal static application

```ts
export default defineConfig({
  site: 'https://docs.example.com',
  adapter: 'static',
  build: {
    targets: ['browser', 'server', 'static']
  }
});
```

The static target requires both browser and server targets because static generation uses the server renderer to produce documents and the browser target for client assets.

## Minimal library

```ts
export default defineConfig({
  adapter: 'static',
  build: {
    targets: ['library'],
    library: {
      entry: ['src/components/Card.vx'],
      formats: ['es']
    }
  }
});
```

A library target cannot be combined with application targets in the same build.
