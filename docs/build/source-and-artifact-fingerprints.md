# Source and artifact fingerprints

VX uses SHA-256 fingerprints for both source state and final output state.

## Source fingerprint

The source fingerprint walks files in stable sorted order and hashes:

```text
relative path + NUL + file bytes + NUL
```

then hashes a stable-key-ordered serialization of build-relevant configuration.

Always excluded directory names are:

```text
.git
.turbo
.vx
node_modules
```

A root-level `dist` directory is excluded, the active `outDir` is explicitly excluded, `release/` files are filtered from source inputs, and `*.log` files are filtered.

Symbolic links encountered by the deterministic walker cause an error rather than being followed.

The serialized extra configuration currently includes adapter, mode, targets, source maps, deterministic/reproducible flags, chunk policy, dependency optimization, assets, favicon, library config, styles, Design System projection, view transformers, route middleware, and SEO.

## Artifact fingerprint

The artifact fingerprint hashes all regular files under `outDir` in sorted order, excluding only `vx.build.json` itself. This lets metadata contain the artifact fingerprint without recursively changing that fingerprint.
