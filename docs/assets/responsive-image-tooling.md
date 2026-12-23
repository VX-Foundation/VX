# Responsive image tooling and `sharp`

The official responsive transformer is optional. VX dynamically loads the `sharp` package only when configured responsive variants are built.

If `sharp` is not installed and responsive image generation is requested, the build fails with an explicit error.

This keeps library workspaces and edge-only projects from inheriting a native image dependency they never use.

The current format options are deliberately explicit:

- PNG: compression level 9 with adaptive filtering;
- AVIF: configured quality with effort 6;
- WebP: configured quality with effort 5 and smart subsampling;
- JPEG: configured quality with MozJPEG and progressive output.

The lower-level `generateResponsiveImageVariants()` accepts an `ImageTransformer`, which keeps the transformation core codec-neutral. Project `vx.config.ts` does not currently expose a custom transformer field; the official build path creates the Sharp transformer.
