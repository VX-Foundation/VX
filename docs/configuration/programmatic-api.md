# Programmatic configuration API

The public Core entrypoint exports the main configuration/orchestration helpers.

## `defineConfig(config)`

Type helper for authored configuration. Returns the same partial object.

## `loadConfig(root?)`

Discovers, loads, and normalizes the project configuration. `root` defaults to `process.cwd()`.

```ts
import { loadConfig } from '@vx-foundation/core';

const config = await loadConfig(process.cwd());
console.log(config.outDir);
```

## `dev(root?)`

Loads configuration, activates integrations, resolves the Design System, and starts the route-aware dev server.

## `build(root?, overrides?)`

Loads configuration, activates integrations, selects the effective adapter, resolves Design System input, and runs the bundler. `BuildOverrides` can override bundler fields except `root`, `outDir`, and `srcDir`.

## `preview(root?, options?)`

Loads the project to resolve root/output, then previews an existing build. Preview options currently expose `host` and `port` independently from `ServerConfig`.

## Lower-level build configuration

`@vx-foundation/bundler` exports `validateBuildOptionsInput()` and `normalizeBuildOptions()` for its build API. Application authors normally use Core rather than constructing lower-level build options manually.
