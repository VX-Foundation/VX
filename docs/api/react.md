# @vx-foundation/react

Official optional React external-island integration for VX.

Current package line: `0.4.0`.

## Public entries

- `.` -> `./dist/index.d.ts`
- `./adapter` -> `./dist/adapter.d.ts`
- `./client` -> `./dist/client.d.ts`
- `./icons` -> `./dist/icons.d.ts`
- `./server` -> `./dist/server.d.ts`
- `./testing` -> `./dist/testing.d.ts`
- `./vite` -> `./dist/vite.d.ts`

## Exported symbols

- `assertReactSource` - function in `source-contract.ts`
- `compileReactSource` - function in `compiler.ts`
- `createReactIcon` - function in `icons.ts`
- `createReactIsland` - function in `client.ts`
- `createReactIslandWithRuntime` - function in `testing.ts`
- `createReactVitePlugin` - function in `vite.ts`
- `mountReactExternal` - function in `client.ts`
- `REACT_SOURCE_EXTENSIONS` - const in `source-contract.ts`
- `ReactClientRuntime` - interface in `testing.ts`
- `reactExternalFrameworkAdapter` - const in `adapter.ts`
- `reactHmrPlan` - function in `hmr.ts`
- `ReactIconComponent` - type in `icons.ts`
- `ReactIsland` - interface in `testing.ts`
- `ReactIslandInstance` - interface in `testing.ts`
- `ReactIslandMountOptions` - interface in `testing.ts`
- `ReactIslandRuntimeOptions` - interface in `testing.ts`
- `ReactRootLike` - interface in `testing.ts`
- `ReactRootOptions` - interface in `testing.ts`
- `ReactRuntime` - interface in `testing.ts`
- `reactSourceExtension` - function in `source-contract.ts`
- `ReactSourceExtension` - type in `source-contract.ts`
- `reactSourceMap` - function in `compiler.ts`
- `renderReactExternal` - function in `server.ts`
- `renderVXIcon` - function in `icons.ts`
- `resolveVXImageProps` - function in `primitives.ts`
- `resolveVXLinkProps` - function in `primitives.ts`
- `transformReactSource` - function in `compiler.ts`
- `VXIcon` - function in `icons.ts`
- `VXImage` - function in `primitives.ts`
- `VXLink` - function in `primitives.ts`
- `VXReactDynamicIconProps` - interface in `icons.ts`
- `VXReactIconProps` - interface in `icons.ts`
- `VXReactImageProps` - interface in `primitives.ts`
- `VXReactLinkProps` - interface in `primitives.ts`
- `VXReactMouseEventLike` - interface in `primitives.ts`
- `VXReactVitePluginOptions` - interface in `vite.ts`

## Stability

Only entries listed above are public. Imports from `src`, `dist`, or undeclared files are unsupported and rejected by the official-application gate.
