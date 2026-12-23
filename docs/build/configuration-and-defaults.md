# Build configuration and defaults

The project-facing shape is `BuildConfig` in `@vx-foundation/types`. The lower-level bundler accepts `BuildOptions`; `normalizeBuildOptions()` turns optional values into `NormalizedBuildOptions`.

## Defaults

| Field | Default |
|---|---|
| `mode` | `production` |
| `sourceMaps` | `hidden` in production, `linked` otherwise |
| `incremental` | `true` |
| `deterministic` | `true` |
| `reproducible` | `true` |
| `bundleAnalysis` | `true` |
| `assets.publicDir` | `public` |
| `assets.publicAssetMode` | `both` |
| `assets.inlineLimitBytes` | `4096` |
| `assets.integrity` | `sha384` |
| `assets.preload` | `true` |
| `assets.prefetch` | `false` |
| `assets.optimize` | `true` |
| `styles.mode` | `static` |

Chunk defaults are `350000` initial bytes, `500000` non-entry chunk bytes, `750000` maximum chunk bytes, `120` browser JS chunks, `20000` minimum Rollup chunk size, and `enforce: false`.

Dependency optimization defaults to enabled with empty `include`/`exclude` arrays and `force: false`.

## Runtime validation

JavaScript config is allowed, so TypeScript is not the security boundary. The bundler checks targets, source map policy, booleans, budgets, asset paths, image formats, library formats, static style paths, favicon paths, Design System shape, and operation identifiers at runtime.

See the Project Configuration manual for Core-level merge/precedence rules. This manual documents the build boundary after configuration reaches the bundler.

## Complete nested configuration surface

The build boundary receives these nested fields from the public types:

```text
BuildConfig
  mode
  targets
  sourceMaps
  incremental
  deterministic
  reproducible
  bundleAnalysis
  chunkPolicy
  dependencyOptimization
  assets
  library

ChunkPolicyConfig
  maxInitialBytes
  maxAsyncBytes
  maxChunkBytes
  maxChunkCount
  minimumSharedBytes
  enforce

DependencyOptimizationConfig
  enabled
  include
  exclude
  force

AssetBuildConfig
  publicDir
  publicAssetMode
  inlineLimitBytes
  integrity
  preload
  prefetch
  optimize
  responsiveImages

LibraryBuildConfig
  entry
  name
  formats
  fileName
  external
```

`responsiveImages` is delegated to the asset pipeline; its detailed request shape and codec behavior are documented in the Assets manual.
