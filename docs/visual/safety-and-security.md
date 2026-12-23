# Visual safety and security

Visual reduces accidental CSS drift by making normal styling compiler-owned and validated.

## Property allowlist

Only properties in the compiler's supported Visual registry are accepted. Unknown property names are errors.

## Unsafe values

Ordinary Visual property values are passed through safe resolvers. Values that would require unsafe raw CSS emission produce `VX_VISUAL_UNSAFE_VALUE` and direct the author to the explicit raw CSS escape hatch.

## Token kinds

When a configured Design System provides `tokenKinds`, Visual checks token/property compatibility before emission. The token kind is preserved in resolved IR.

## Governed assets

Design-system resources are represented as verified `asset.<name>` references with source path, public path, integrity, and optional media type. Resource-capable Visual properties do not accept arbitrary ungoverned `url(...)` as a substitute for a governed asset.

## Static stylesheet boundary

`styles.files` accepts only files contained by the project root. Build normalization rejects paths outside the root, symbolic links, missing files, and non-regular files.

## Raw CSS is explicit

The `css { "..." }` block is intentionally less constrained than typed properties. It exists so exceptional CSS remains visible and auditable in source instead of being smuggled through normal property values.
