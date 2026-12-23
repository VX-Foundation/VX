# Asset metadata

VX inspects output files and records metadata when it can do so deterministically without decoding the full media payload.

The current inspector can expose:

```ts
interface AssetMetadata {
  width?: number;
  height?: number;
  format?: string;
  mediaType?: string;
  durationSeconds?: number;
}
```

Image dimensions are currently read for PNG, GIF, WebP, JPEG, and SVG. SVG dimensions come from explicit `width`/`height` or from a valid `viewBox`.

`durationSeconds` is part of the public metadata shape but the current inspector does not populate media duration. Documentation and tooling must not assume that field is available for audio/video today.
