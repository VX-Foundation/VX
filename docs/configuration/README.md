# VX Project Configuration

`vx.config.ts` is the application-level configuration contract for VX. It connects project paths, development behavior, deployment adapters, builds, assets, static CSS, favicons, SEO, Design Systems, plugins, organization policy, and experimental switches without replacing route-level or component-level contracts.

## What belongs here

Use project configuration for behavior that applies to the application or build as a whole. Route behavior belongs in `route.json`, page/layout metadata belongs in `#meta`, and component styling belongs in Visual. This separation keeps `vx.config.ts` small enough to reason about while still acting as the orchestration boundary for framework subsystems.

```ts
import { defineConfig } from '@vx-foundation/core';

export default defineConfig({
  site: 'https://example.com',
  adapter: 'node',
  styles: { mode: 'static', files: ['src/styles/global.css'] },
  build: {
    targets: ['browser', 'server'],
    deterministic: true,
    reproducible: true
  }
});
```

## Source of truth

The public shape is `VXConfig` in `@vx-foundation/types`. `defineConfig()` is a type helper. `loadConfig()` discovers and normalizes the project file. Build-specific validation and defaults are then applied by `@vx-foundation/bundler` before build output is mutated.

## Recommended reading order

1. Getting started and file resolution.
2. Paths and project layout.
3. Development server and adapters.
4. Build targets, source maps, reproducibility, and chunks.
5. Assets, `public/`, favicons, and static styles.
6. SEO and Design Systems configuration boundaries.
7. Plugins and organization policy.
8. Defaults, precedence, validation, troubleshooting, and the API reference.

## Important boundaries

- `site` currently feeds `seo.siteUrl` when SEO does not define its own `siteUrl`; it is not a universal origin setting for unrelated subsystems.
- `styles.files` is global/static CSS. Visual remains the native compiled styling system.
- `build.assets.publicDir` changes the public asset directory for dev/build and favicon discovery.
- `seo: false` changes search visibility; it does not remove page titles.
- `designSystem`, `designSystemProvider`, and plugin-published design systems are mutually exclusive active sources after orchestration.
- `integrations` activate Plugin API integrations and are constrained by `plugins` policy.
- `server` applies to `vx dev`; `vx preview` has its own host/port CLI options.

The chapters below document the behavior that exists in the current framework, including current limitations where the type surface is wider than runtime wiring.
