# Source maps, incremental builds, determinism, and reproducibility

These build switches describe different guarantees and should not be treated as synonyms.

## `sourceMaps`

Allowed values:

```text
false
hidden
linked
inline
```

Default after build normalization:

- production mode → `hidden`
- development mode → `linked`

The CLI accepts `--sourcemap none|linked|hidden|inline`; `none` maps to `false`.

## `incremental`

Default: `true`.

Enables reuse of the bundler's incremental build cache when the build fingerprint allows it.

## `deterministic`

Default: `true`.

Marks the build contract as deterministic and participates in build metadata/fingerprinting expectations.

## `reproducible`

Default: `true`.

Expresses the stronger production intent that equivalent source/configuration should produce reproducible artifacts within the framework's controlled inputs.

## `bundleAnalysis`

Default: `true`.

When enabled, the build can emit bundle-analysis metadata and compare chunk output with configured chunk policy.

These options do not make arbitrary user code, external network sources, or plugins reproducible by themselves. Design-system remote acquisition and Plugin API execution have their own lock/cache/trust controls.
