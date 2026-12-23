# VX Assets and `public/`

VX owns a deterministic asset pipeline for application files that must reach the browser as files rather than component markup. The default `public/` directory, browser build artifacts, responsive image variants, Design System resources, resource hints, integrity metadata, and site icons are normalized into one production manifest contract.

This manual documents the implementation that exists in the framework today. It distinguishes public files from imported build assets, explains the three public publication modes, and gives favicon guidance without claiming automatic artwork or icon derivation that VX does not currently perform.

## Mental model

```text
project files / public / compiler output / Design System assets
                     │
                     ▼
              VX asset pipeline
                     │
        ┌────────────┼────────────┐
        ▼            ▼            ▼
   optimize      hash/SRI      metadata
        │            │            │
        └────────────┼────────────┘
                     ▼
              dist/client
                     │
        ┌────────────┼────────────┐
        ▼            ▼            ▼
 vx.assets.json  vx.hints.json  vx.icons.json
                     │
                     ▼
               deployment adapter
```

## Recommended reading order

1. [Getting started](getting-started.md)
2. [Architecture](architecture.md)
3. [`public/` directory](public-directory.md)
4. [Asset pipeline](asset-pipeline.md)
5. [Publication modes](public-asset-modes.md)
6. [Hashing and cache identity](hashing-and-cache.md)
7. [Integrity](integrity.md)
8. [Responsive images](responsive-images.md)
9. [Favicon system](favicon-overview.md)
10. [Professional favicon sets](favicon-professional-sets.md)
11. [Security](security.md)
12. [Framework contract](framework-contract.md)
13. [Production checklist](production-checklist.md)

## Important boundaries

- `public/` is copied by VX and is not the same thing as an asset imported into a browser module.
- `assets.inlineLimitBytes` is forwarded to the Vite browser build; public files copied by VX are not inlined by the public-copy pipeline.
- General optimization is deterministic and lossless. Responsive image transcoding/resizing is a separate optional path backed by `sharp`.
- VX validates and publishes favicon candidates, but it does not currently generate an ICO, PNG family, or Apple touch icon from one source image.
- A favicon is document metadata. It does not depend on hydration and VX does not preload it.
