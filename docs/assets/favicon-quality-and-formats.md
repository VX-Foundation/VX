# Favicon quality and format gates

VX performs build/dev validation designed to prevent avoidable quality loss.

## SVG

An SVG favicon must:

- contain an `<svg>` document;
- declare a `viewBox`.

The resulting link uses:

```html
<link rel="icon" type="image/svg+xml" sizes="any" ...>
```

The `viewBox` requirement lets the same vector artwork scale without raster upscaling at high device pixel densities.

## PNG

PNG favicon files must:

- contain a valid PNG header;
- be square;
- be at least 32×32 for `rel="icon"`;
- match dimensions encoded in a `favicon-WxH.png` filename.

VX reads dimensions from the PNG header and emits exact `sizes="WxH"` metadata.

## ICO

VX reads the ICO image directory, validates that it contains at least one image, and requires at least one 32×32 or larger entry. Every encoded directory size is emitted in the `sizes` attribute. An ICO can therefore carry multiple compatibility sizes in one file.

## Apple touch icon

The file must be PNG, square, and at least 180×180.

## Budget

Each favicon candidate is limited to 512 KiB.
