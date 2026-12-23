# Favicon system overview

VX treats favicons as a first-class document/asset contract rather than a hand-written `<link>` in every layout.

The system has four responsibilities:

1. discover or accept explicitly configured icon files from the public directory;
2. validate their format and dimensions;
3. resolve production references through the asset manifest so framework-owned links can use content-hashed output;
4. expose the resolved icon set to server/static document rendering through `vx.icons.json`.

Because icons are attached at the document layer, they work in SSR, static generation, client-rendered routes, and `hydration: none` pages.

## Supported favicon formats

The favicon resolver currently supports:

```text
.svg
.png
.ico
```

Apple touch icons must be PNG.

VX does not currently synthesize a site icon from a logo or generate missing raster/ICO candidates from an SVG. The developer owns the artwork; VX owns validation, selection, publication, hashing, and document integration.
