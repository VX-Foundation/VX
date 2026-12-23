# Build API reference

The public package root exports the Vite integration, build API, asset API, build utilities, adapter types/capabilities, and selected official adapter helpers.

## Main build API

```ts
import { build } from '@vx-foundation/bundler';
```

Key types:

```text
BuildOptions
NormalizedBuildOptions
BuildResult
BuildMetadata
BuildArtifact
BundleAnalysis
LibraryBuildOptions
```

`BuildOptions` currently contains:

```text
root
outDir
adapter
srcDir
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
styles
favicon
designSystem
viewTransformers
routeMiddlewares
seo
```

## Build utilities

The `./build` export surface re-exports:

```text
normalizeBuildOptions
validateBuildOptionsInput
sourceFingerprint
artifactFingerprint
fileHash
readBuildCache
writeBuildCache
writeBuildMetadata
analyzeBuild
writeBundleAnalysis
```

## Vite integration

```text
vitePluginVX
VX_FOUNDATION_STYLES_PATH
VX_DEV_STYLES_PATH
VXPluginOptions
```

## Adapter/capability APIs

```text
adapterCapabilities
officialAdapters
runDeploymentAdapter
analyzeAdapterCompatibility
assertAdapterCompatibility
resolveAdapterCapabilities
runNodeAdapter
runStaticAdapter
```

Application authors normally use `@vx-foundation/core`; lower-level APIs are intended for framework tooling, adapters, tests, and advanced controlled integrations.
