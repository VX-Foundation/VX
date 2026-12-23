# @vx-foundation/vue

Official optional Vue external-island integration for VX.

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

- `assertVueSource` - function in `source-contract.ts`
- `compileVueSource` - function in `compiler.ts`
- `createVueIcon` - function in `icons.ts`
- `createVueIsland` - function in `client.ts`
- `createVueIslandWithRuntime` - function in `testing.ts`
- `createVueVitePlugin` - function in `vite.ts`
- `mountVueExternal` - function in `client.ts`
- `renderVXIcon` - function in `icons.ts`
- `resolveVXImageProps` - function in `primitives.ts`
- `resolveVXLinkProps` - function in `primitives.ts`
- `transformVueSource` - function in `compiler.ts`
- `VUE_SOURCE_EXTENSIONS` - const in `source-contract.ts`
- `VueApplicationLike` - interface in `testing.ts`
- `vueExternalFrameworkAdapter` - const in `adapter.ts`
- `vueHmrPlan` - function in `hmr.ts`
- `VueIsland` - interface in `testing.ts`
- `VueIslandInstance` - interface in `testing.ts`
- `VueIslandMountOptions` - interface in `testing.ts`
- `VueRuntime` - interface in `testing.ts`
- `vueSourceExtension` - function in `source-contract.ts`
- `VueSourceExtension` - type in `source-contract.ts`
- `vueSourceMap` - function in `compiler.ts`
- `VXIcon` - const in `icons.ts`
- `VXImage` - const in `primitives.ts`
- `VXLink` - const in `primitives.ts`
- `VXVueIconProps` - type in `icons.ts`
- `VXVueVitePluginOptions` - interface in `vite.ts`

## Stability

Only entries listed above are public. Imports from `src`, `dist`, or undeclared files are unsupported and rejected by the official-application gate.
