# Configuration file discovery and loading

`loadConfig(root)` searches the supplied project root for exactly these filenames, in this order:

1. `vx.config.ts`
2. `vx.config.mts`
3. `vx.config.js`
4. `vx.config.mjs`

The first existing candidate wins. VX does not currently search for `vx.config.cjs`, nested configuration files, environment-suffixed variants such as `vx.config.production.ts`, or multiple files to merge.

## Default export

The selected file is loaded through Jiti and must default-export an object.

```ts
import { defineConfig } from '@vx-foundation/core';

export default defineConfig({
  adapter: 'node'
});
```

A primitive, array, `null`, or otherwise non-object default export is rejected.

## Project root

The effective `root` is the `root` argument supplied to `loadConfig()`/`dev()`/`build()`/`preview()`, resolved by the caller. A `root` property written inside `vx.config.ts` does not override it; Core sets `root` on the resolved `VXConfig` from the function argument.

This matters for tools and monorepos:

```ts
const config = await loadConfig('/workspace/apps/store');
// config.root === '/workspace/apps/store'
```

## TypeScript support

The configuration file can be TypeScript without a separate precompile step because Core loads it dynamically. The configuration still should remain deterministic and should avoid reading arbitrary mutable external state when a reproducible build is required.

## No implicit environment file loader

The current VX project configuration contract does not expose a top-level `env` option and does not document an automatic `.env` loader as part of `loadConfig()`. Environment-backed credentials that do exist in subsystems, such as controlled remote Design System acquisition, reference environment-variable **names** in their specific contracts rather than exposing secret values in configuration.
