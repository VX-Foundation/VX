# Asset manifests

VX currently writes three client-side build manifests relevant to this subsystem.

## `vx.assets.json`

Contains:

```text
version
algorithm
assets[]
bySource
responsiveImages[] (when responsive transforms are requested or discovered)
```

Each `AssetRecord` includes stable id, source/output/public paths, kind, byte size, content hash, optional SRI, immutable/critical flags and optional metadata.

## `vx.hints.json`

Contains deterministic `entry` and `deferred` resource-hint lists.

## `vx.icons.json`

Contains resolved `icon` and `apple-touch-icon` link records for deployment bootstrap/document rendering.

These files are framework/deployment contracts. Application code should prefer public APIs rather than mutating the manifests after build.
