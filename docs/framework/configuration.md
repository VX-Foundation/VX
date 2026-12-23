# Configuration

`vx.config.ts` is VX's application-level orchestration contract. The complete source-driven manual now lives in [`../configuration/README.md`](../configuration/README.md).

Use `defineConfig()` from `@vx-foundation/core` for typed authoring. Core discovers `vx.config.ts`, `.mts`, `.js`, or `.mjs`, normalizes project defaults, applies organization policy, and then passes the relevant configuration to dev/build/preview orchestration.

The full manual documents project paths, `site`, development server behavior, adapters, build targets, source maps, reproducibility, chunk budgets, dependency optimization, `public/` assets, responsive images, favicons, static CSS, library builds, SEO, Design Systems, Plugin API policy, organization policy, validation, precedence, programmatic APIs, and all current runtime limitations.

Configuration is intentionally not a catch-all: route policies remain in route configuration, page/layout metadata remains in `#meta`, Visual remains the native component styling system, and TypeScript aliases remain in `tsconfig.json`.
