# VX Plugin API for Design Systems

The VX Plugin API for Design Systems is the governed ingestion and projection subsystem that turns external design-system data into the validated `DesignSystemIR` consumed by the VX Visual compiler.

It is not a second CSS engine. Providers and plugins produce data; the VX host validates, resolves, governs, and projects that data into `VisualDesignSystem`, and the existing compiler emits the final CSS.

## What this manual covers

This manual documents the implementation that exists in the framework today:

- declarative `designSystemProvider` sources;
- local files and controlled remote acquisition;
- VX Design System IR v1;
- DTCG/W3C Design Tokens provider;
- Tokens Studio legacy and DTCG-shaped payloads;
- Figma Variables REST API payloads and governed Figma acquisition;
- custom plugins with the `design-system-provider` capability;
- semantic revision hashes and component mappings;
- tokens, aliases, themes, variants, breakpoints, component contracts, assets, and roles;
- supply-chain locks, attestations, signatures, approvals, trust roots, source policies, and asset integrity;
- import cache, remote response cache, plugin cache, `normal`/`verify`/`bypass`, and the `design:lock` trust-mint barrier;
- local watch sessions, semantic diffs, and the current full-reload behavior;
- diagnostics and the provenance that is actually available today;
- Style Dictionary interoperability, provider-stage contrast validation, token type generation, incremental transformation, and per-token source diagnostics.

## The processing model

```text
external source or plugin
        |
        v
acquisition/provider boundary
        |
        v
DesignSystemProviderResult
  - metadata
  - system: DesignSystemIR
  - mappings
  - revision
  - warnings
        |
        v
validation + resolution + security
        |
        v
VisualDesignSystem
        |
        v
VX Visual compiler
        |
        v
static CSS
```

The framework accepts exactly one active design-system source: an inline `designSystem`, one `designSystemProvider`, or one plugin publication. Conflicting sources fail with `VX_DESIGN_SYSTEM_SOURCE_CONFLICT`.

## Start here

1. [Architecture](./architecture.md)
2. [Getting started](./getting-started.md)
3. [Configuration and source selection](./configuration-and-source-selection.md)
4. [Provider API](./provider-api.md)
5. [Plugin API](./plugin-api.md)
6. [Security, cache, lock, and attestations](./cache-lock-and-attestations.md)
7. [API reference](./api-reference.md)
8. [Framework fidelity contract](./framework-contract.md)

## Provider support matrix

| Source | Current VX contract |
| --- | --- |
| VX Design System IR JSON | Native |
| DTCG/W3C Design Tokens payload | Native provider for the documented supported token types |
| Tokens Studio legacy JSON | Native |
| Tokens Studio DTCG-shaped JSON | Native |
| Figma Variables REST API payload | Native |
| Generic local JSON | Only when the JSON matches a supported provider format |
| Generic HTTPS JSON | Only when it matches a supported provider format and remote policy allows acquisition |
| Style Dictionary | Native declarative `format: "style-dictionary"` JSON import; arbitrary Style Dictionary code/config is never executed |
| Arbitrary executable importer | Not accepted by `designSystemProvider`; custom executable integration must go through the Plugin API |

## Current feature-status truth

- **Contrast validation:** `designSystemProvider.contrast` validates resolved foreground/background color-token pairs during import with `aa-large`, `aa`, `aaa`, or an explicit minimum ratio.
- **Token type generation:** the compiler receives `tokenKinds` and performs semantic token-kind checks, but the Design System subsystem does not currently emit a generated token-name `.d.ts` contract.
- **Incremental transformation:** provider sessions calculate semantic changes, while the current dev-server integration invalidates the complete module graph and performs a full reload after an accepted design-system update.
- **Physical token provenance:** diagnostics identify semantic paths such as `$.tokens.color.brand`, provider/source identity, and resolved-token semantic source; external file line/column and complete reference-chain locations are not currently retained by the provider result.
- **Style Dictionary:** native declarative JSON import is exposed by `DesignSystemProviderConfigFormat`; executable Style Dictionary configuration remains outside the provider trust boundary.

These are framework facts, not roadmap promises.
