# Diagnostics and provenance

VX exposes multiple provenance layers with different precision.

## IR diagnostics

```ts
{
  code,
  severity,
  path,
  message,
  suggestion?
}
```

The path is a semantic document/IR path.

Diagnostics cover document shape, unsafe keys, limits, token/reference errors, kind mismatches, CSS-variable collisions, aliases, themes, variants, components, assets, resource URLs, and breakpoints.

## Provider source metadata

Provider metadata can retain a `source` identity and provider-specific warnings.

## Plugin provenance

Plugin publication adds immutable provenance for plugin identity, execution, deterministic declaration, source identity/kind/integrity, package version, detached manifest, signer, and manifest integrity.

## Resolved-token semantic source

`ResolvedDesignTokenIR.source` records semantic origin within the design system.

## Current physical-location limitation

The provider result does not preserve a complete source map with external file line/column for every normalized token or full reference chain.

Do not document token-level external line/column provenance as implemented until the provider/result contract actually carries it.
