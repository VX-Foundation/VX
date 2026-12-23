# Build configuration overview

The `build` object controls bundler-level behavior.

```ts
export default defineConfig({
  build: {
    mode: 'production',
    targets: ['browser', 'server'],
    sourceMaps: 'hidden',
    incremental: true,
    deterministic: true,
    reproducible: true,
    bundleAnalysis: true
  }
});
```

The public `BuildConfig` contains:

- `mode`
- `targets`
- `sourceMaps`
- `incremental`
- `deterministic`
- `reproducible`
- `bundleAnalysis`
- `chunkPolicy`
- `dependencyOptimization`
- `assets`
- `library`

## Two layers of defaults

Core preserves the authored `build` object. The bundler's `normalizeBuildOptions()` then resolves concrete defaults after the adapter is known. This is why target defaults depend on the adapter.

## CLI overrides

`vx build` can override selected fields at invocation time: mode, targets, adapter, source maps, incremental build, and bundle analysis. Programmatic `build(root, overrides)` follows the same precedence: `config.build` is spread first, then call-site overrides.

The CLI does not expose every `BuildConfig` field as a command-line flag. Long-lived policy such as chunk budgets, asset settings, or library entrypoints belongs in `vx.config.ts`.
