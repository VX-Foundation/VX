# @vx-foundation/svelte

Official optional Svelte external-island integration for VX.

Current package line: `0.3.0`.

## Public entries

- `.` -> `./dist/index.d.ts`
- `./adapter` -> `./dist/adapter.d.ts`
- `./client` -> `./dist/client.d.ts`
- `./icons` -> `./dist/icons.d.ts`
- `./server` -> `./dist/server.d.ts`
- `./testing` -> `./dist/testing.d.ts`
- `./vite` -> `./dist/vite.d.ts`

## Exported symbols

- `assertSvelteSource` - function in `source-contract.ts`
- `compileSvelteSource` - function in `compiler.ts`
- `createSvelteIsland` - function in `client.ts`
- `createSvelteIslandWithRuntime` - function in `testing.ts`
- `createSvelteVitePlugin` - function in `vite.ts`
- `mountSvelteExternal` - function in `client.ts`
- `renderSvelteExternal` - function in `server.ts`
- `renderVXIcon` - function in `icons.ts`
- `resolveVXImageProps` - function in `primitives.ts`
- `resolveVXLinkProps` - function in `primitives.ts`
- `SVELTE_SOURCE_EXTENSIONS` - const in `source-contract.ts`
- `SvelteActionReturn` - interface in `primitives.ts`
- `svelteExternalFrameworkAdapter` - const in `adapter.ts`
- `svelteHmrPlan` - function in `hmr.ts`
- `SvelteIsland` - interface in `testing.ts`
- `SvelteIslandInstance` - interface in `testing.ts`
- `SvelteIslandMountOptions` - interface in `testing.ts`
- `SvelteIslandOptions` - interface in `testing.ts`
- `SvelteRuntime` - interface in `testing.ts`
- `svelteSourceExtension` - function in `source-contract.ts`
- `SvelteSourceExtension` - type in `source-contract.ts`
- `svelteSourceMap` - function in `compiler.ts`
- `transformSvelteSource` - function in `compiler.ts`
- `vxIcon` - function in `icons.ts`
- `vxImage` - function in `primitives.ts`
- `vxLink` - function in `primitives.ts`
- `VXSvelteIconOptions` - interface in `icons.ts`
- `VXSvelteVitePluginOptions` - interface in `vite.ts`

## Stability

Only entries listed above are public. Imports from `src`, `dist`, or undeclared files are unsupported and rejected by the official-application gate.
