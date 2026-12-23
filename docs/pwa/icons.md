# Icons

P1 integrates PWA image resources with the existing VX asset pipeline. The PWA package does not create a second image optimizer and does not upscale a tiny favicon into a fake high-resolution application icon.

## Automatic discovery

With:

```ts
pwa({ icons: 'auto' })
```

VX looks for published local candidates using these conventions:

```text
public/pwa-192x192.png
public/pwa-512x512.png
public/favicon-192x192.png
public/favicon-512x512.png
public/pwa-maskable-192x192.png
public/pwa-maskable-512x512.png
public/favicon.svg
```

Only files that actually exist in the VX Asset Manifest are included. Their final `src` values come from the published/fingerprinted asset URL.

## Explicit icons

```ts
pwa({
  icons: [
    {
      src: 'brand/app-192.png',
      purpose: ['any']
    },
    {
      src: 'brand/app-512.png',
      purpose: ['any']
    },
    {
      src: 'brand/app-maskable-512.png',
      purpose: ['maskable']
    }
  ]
})
```

`src` is relative to the configured public directory. Remote URLs are intentionally rejected in P1.

## Dimensions and MIME types

For raster assets already inspected by the VX pipeline, P1 derives `sizes` from actual dimensions. SVG can use `sizes: "any"`. If the asset pipeline cannot infer dimensions, the resource must provide explicit `sizes`.

Application icons with known width/height must be square. A non-square icon fails with `VX_PWA_ICON_NOT_SQUARE` instead of being silently emitted.

The `type` member is taken from asset metadata when available, then inferred from supported image extensions. An explicit `type` must be an image MIME type.

## `maskable`

A `maskable` resource is separate design intent, not an automatic crop of an ordinary icon. VX therefore discovers dedicated `pwa-maskable-*` files or accepts an explicit `purpose: ['maskable']`; it does not claim that a normal icon is maskable.

P1 emits warnings when a build lacks a high-quality general-purpose icon or a maskable icon:

```text
VX_PWA_ICON_192_RECOMMENDED
VX_PWA_ICON_512_RECOMMENDED
VX_PWA_MASKABLE_ICON_RECOMMENDED
```

The warnings do not fabricate missing assets.

## Fail-closed resource diagnostics

Important errors include:

```text
VX_PWA_ICON_MISSING
VX_PWA_ASSET_NOT_FOUND
VX_PWA_ASSET_SIZE_UNKNOWN
VX_PWA_ICON_NOT_SQUARE
```

The PWA build consumes the already-produced VX Asset Manifest; it does not scan arbitrary filesystem paths or fetch the network.
