# Provider API

`@vx-foundation/design-system-providers` contains the official deterministic importers.

## Public importers

```text
importVxDesignSystemIR
importDtcgDesignTokens
importTokensStudio
importFigmaVariables
importStyleDictionary
```

It also exports `DesignSystemProviderSession` and `watchDesignSystemFile`.

## Common result

```ts
{
  metadata: {
    id,
    format,
    source?,
    deterministic: true,
    pipelineVersion: 1
  },
  system,
  mappings,
  revision,
  warnings
}
```

The importer validates the final IR and component mappings before returning.

## Limits

Official external providers enforce:

```text
maximum provider payload: 4 MiB
maximum external tokens: 16,384
maximum external nesting depth: 64
```

Figma adds collection/variable/mode limits.

## Strict JSON

String payloads are parsed by the strict Design System JSON parser. Provider inputs are data, not executable JavaScript.

## Direct library use

Library consumers can call provider functions directly. Application code normally uses `designSystemProvider` so Core also owns acquisition, security verification, assets, caching, and visual projection.
