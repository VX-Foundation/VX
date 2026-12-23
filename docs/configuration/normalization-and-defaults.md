# Configuration normalization and defaults

VX configuration is normalized in stages rather than by one monolithic schema.

## Core defaults from `loadConfig()`

When omitted:

```text
srcDir              src
outDir              dist
styles.mode         static
styles.files        []
server.port         4000
server.strictPort   false
server.https        false
adapter             node
integrations        []
experimental        {}
seo                  normalized SEO defaults
```

`root` always comes from the caller.

## Build defaults

After the adapter is known, `normalizeBuildOptions()` supplies:

```text
mode                     production
sourceMaps               hidden in production, linked in development
incremental              true
deterministic            true
reproducible             true
bundleAnalysis           true
assets.publicDir         public
assets.publicAssetMode   both
assets.inlineLimitBytes  4096
assets.integrity         sha384
assets.preload           true
assets.prefetch          false
assets.optimize          true
styles.mode              static
```

Chunk and dependency defaults are documented in their dedicated chapters.

## Adapter-dependent defaults

`build.targets` is not a fixed default. It is selected from the adapter: Node-like, edge-like, and static adapters have different target sets.

## Why this matters

Documentation and tooling should distinguish **authored configuration**, **resolved project configuration**, and **normalized build options**. A missing property in `vx.config.ts` does not imply a missing value at build time.
