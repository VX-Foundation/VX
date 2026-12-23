# Bundle analysis

`bundleAnalysis` defaults to `true`. After target/deployment output exists, VX walks these directories when present:

```text
client  → browser
server  → server
edge    → edge
static  → static
library → library
deploy   → deployment
```

For each regular file the analyzer records:

```text
path
raw bytes
gzip bytes (level 9)
brotli bytes
SHA-256
kind
target
```

The result is written to:

```text
vx.bundle-analysis.json
```

`totals` aggregates bytes/compressed bytes/file count by target. `artifacts` is path-sorted. `violations` contains chunk-policy findings when enforcement is not enabled.

## Artifact classification

The analyzer uses output-path/name heuristics to classify `entry`, `chunk`, `asset`, `manifest`, and `adapter` artifacts. This is sufficient for the current budget contract but is not a full Rollup module graph report with per-source contribution attribution.

The machine-readable `BuildArtifact` field names are:

```text
path
bytes
gzipBytes
brotliBytes
hash
kind
target
```
