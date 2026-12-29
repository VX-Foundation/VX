# Build framework contract

This manual is grounded in the current source files below.

```text
packages/types/src/config.ts

packages/bundler/src/build.ts
packages/bundler/src/build/types.ts
packages/bundler/src/build/options.ts
packages/bundler/src/build/validation.ts
packages/bundler/src/build/cache.ts
packages/bundler/src/build/fingerprint.ts
packages/bundler/src/build/analysis.ts
packages/bundler/src/build/browser-manifest.ts
packages/bundler/src/build/library.ts

packages/bundler/src/plugin.ts
packages/bundler/src/operations.ts
packages/bundler/src/assets/*
packages/bundler/src/site-icons.ts
packages/bundler/src/adapters/*

packages/router/src/build/codegen.ts
packages/core/src/cli/cli.ts
```

## Fidelity rules

Documentation must not claim a build optimization solely because Vite/Rollup could theoretically perform it. It must be configured or used by VX source.

Current contracts that must remain explicit include:

- browser CSS consolidation with `cssCodeSplit: false`;
- route JavaScript dynamic imports;
- stable runtime/router/vendor manual chunks;
- browser-only forwarding of `dependencyOptimization`;
- exact source-map defaults and hidden browser map relocation;
- whole-build incremental reuse conditions;
- reproducibility comparison requiring a valid previous incremental record;
- the current raw-byte/count chunk analyzer semantics;
- post-build `process.env` and Node-edge scans;
- adapter output containment;
- custom adapter/transformer code as an executable trust boundary.

If implementation changes, the build documentation fidelity gate must change in the same release.
