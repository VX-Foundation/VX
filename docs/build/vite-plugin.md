# `vitePluginVX()`

`vitePluginVX()` is the compiler/router bridge installed as a Vite `pre` plugin.

It owns:

- compilation of `.vx` component projects for client and server targets;
- virtual application/browser/server/edge/node/endpoint/manifest modules;
- virtual compiler CSS modules;
- TypeScript `paths` alias projection into Vite resolve aliases;
- Design System synchronization;
- HMR component-contract comparison;
- project Design System asset serving in development;
- optional view-transform operations.

## Compilation

When Vite transforms a `.vx` file, the plugin calls `compileComponentProject()`, fails on the first compiler error with source location, normalizes generated imports to VX virtual component IDs, and stores both client and server variants.

Vite is therefore a bundling host, not the semantic compiler for the VX language.

## HMR

On updates the plugin recompiles the component graph and compares HMR signatures. Compatible changes can preserve state; incompatible changes request a full reload. Application-route graph changes invalidate the relevant virtual application modules.
