# Getting started with VX builds

For application authors, start with the CLI:

```bash
vx build
```

The CLI loads `vx.config.ts`, applies invocation-time overrides, and delegates to `@vx-foundation/core`, which activates project integrations and calls the bundler.

A typical production configuration is intentionally small:

```ts
import { defineConfig } from '@vx-foundation/core';

export default defineConfig({
  adapter: 'node',
  build: {
    sourceMaps: 'hidden',
    incremental: true,
    deterministic: true,
    reproducible: true,
    bundleAnalysis: true
  }
});
```

The resolved defaults already match those values in production, so only write them when the project wants the policy to be explicit.

## CLI overrides

```bash
vx build \
  --mode production \
  --target browser,server \
  --adapter node \
  --sourcemap hidden
```

`--no-incremental` and `--no-analysis` disable those two behaviors for that invocation. Long-lived chunk budgets, asset rules, library entries, and dependency optimization belong in `vx.config.ts`.

## What a normal Node application emits

A browser + server build commonly contains:

```text
dist/
├─ client/
│  ├─ assets/
│  ├─ vx.assets.json
│  ├─ vx.hints.json
│  └─ vx.icons.json
├─ server/
│  ├─ vx-server.mjs
│  ├─ server.mjs
│  └─ chunks/
├─ deploy/
│  └─ node/...
├─ vx.routes.json
├─ vx.capabilities.json
├─ vx.bundle-analysis.json
└─ vx.build.json
```

Exact deployment files depend on the selected adapter. Static output can additionally place generated HTML and `vx.static.json` under `dist/client/`.

## When to use the lower-level API

Tooling can call:

```ts
import { build } from '@vx-foundation/bundler';

const result = await build({
  root: process.cwd(),
  adapter: 'node'
});
```

This bypasses Core's project-integration orchestration. Prefer Core for normal applications so plugin policy, project configuration, Design System resolution, and other framework-level behavior remain active.
