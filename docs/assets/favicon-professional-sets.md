# Building a professional favicon set

VX can make favicon delivery more robust by combining multiple standards-friendly candidates instead of forcing one raster image to serve every context.

A strong current setup is:

```text
public/
├─ favicon.ico
├─ favicon-32x32.png
├─ favicon-192x192.png
├─ favicon.svg
└─ apple-touch-icon.png
```

## What each file contributes

- `favicon.svg` is the scalable primary candidate. With a proper `viewBox`, it stays crisp across browser zoom and high-density displays.
- `favicon.ico` can carry several embedded raster sizes for compatibility contexts. VX reads the actual directory rather than claiming sizes that are not present.
- `favicon-32x32.png` gives an exact small raster candidate when a PNG is preferred.
- `favicon-192x192.png` gives a larger raster candidate without forcing the browser to upscale 32×32 artwork.
- `apple-touch-icon.png` provides a dedicated high-resolution home-screen candidate and must be at least 180×180.

VX emits fallbacks before the scalable SVG candidate, records exact types/sizes, and lets the browser select the most suitable candidate.

## Why this is more elaborate than one `favicon.ico`

A multi-candidate set separates compatibility from scalable modern artwork. The browser does not have to stretch a tiny raster asset for every density, and the application can preserve a crisp vector mark where SVG favicons are supported.

## What VX automates today

VX automates:

- discovery;
- dimension inspection;
- SVG scalability validation;
- ICO directory inspection;
- size/format validation;
- deterministic candidate ordering;
- production hashing lookup;
- document `<link>` generation through server/static metadata;
- dev invalidation when icon files change.

VX does **not** currently create those five files from one source. Artwork derivation, safe-zone design, monochrome variants, platform-specific masking, and raster export remain an authoring/design step outside the framework.

That boundary matters: the framework can preserve fidelity and prevent bad delivery choices, but it cannot invent a visually correct small-size icon from a complex logo without product/design intent.
