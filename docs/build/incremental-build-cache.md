# Incremental build cache

With `incremental: true` (the default), VX stores one build-cache record at:

```text
.vx/cache/build.json
```

The record contains:

```text
sourceFingerprint
artifactFingerprint
serializable BuildResult fields
```

## Reuse conditions

VX reuses the previous build without invoking Vite only when all of these are true:

1. the cache record exists and parses;
2. the current source fingerprint equals the cached source fingerprint;
3. `outDir` still exists;
4. the current output artifact fingerprint equals the cached artifact fingerprint;
5. `outDir/vx.build.json` exists.

If an output file was edited/deleted, the artifact fingerprint changes and the cache is not reused.

When reuse succeeds, VX re-reads `vx.assets.json` and `vx.hints.json` when available so the returned `BuildResult` can expose those parsed manifests.

## Scope

This is a whole-build reuse cache. It is not currently a persistent per-module compiler cache that selectively reruns only affected Rollup transforms during a production build.
