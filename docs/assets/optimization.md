# Asset optimization

`build.assets.optimize` defaults to `true`.

The general public-file optimizer is intentionally deterministic and lossless. It currently performs:

- SVG whitespace/comment compaction;
- PNG metadata stripping for selected non-image-data metadata chunks;
- JPEG APP1/EXIF and comment metadata stripping.

Other asset families pass through unchanged in this layer.

## What it does not do

General `optimizeAsset()` does not resize images, convert PNG to WebP/AVIF, recompress video, subset fonts, or synthesize favicons. Responsive image transformation is a separate explicitly configured feature.
