# Content hashing and cache identity

VX computes a deterministic content hash from the final bytes that will be served. Public optimization therefore runs before the hashed filename is chosen.

The current public hash is used in names such as:

```text
logo.<hash>.svg
```

Responsive image variants also include their content hash:

```text
hero-960w-<hash>.webp
```

`AssetRecord.immutable` is true when a filename carries a recognized content hash or the output lives under `/assets/`.

## Current Node-adapter cache boundary

The generated Node adapter configures its static handler with `immutablePrefix: '/assets/'`. Therefore `/assets/...` gets the one-year immutable cache policy from that handler. A root-level hashed public file such as `/favicon.<hash>.svg` is content-addressed and marked immutable in `vx.assets.json`, but the current Node static handler still gives it the normal non-`/assets/` max-age unless the deployment layer overrides caching.

The hash still provides cache busting. If long-lived immutable caching for root-level hashed public files is required, configure that policy in the hosting/CDN layer until the adapter broadens its immutable-path logic.
