# Responsive images

The official `Image` widget can opt a literal local public image into build-time responsive optimization directly:

```vx
#view
  Image @hero {
    src: "/images/hero.png"
    alt: "Product overview"
    responsive: true
    placeholder: "blur"
  }

  @hero {
    width: fill
    maxWidth: 960
    objectFit: cover
  }
#end view
```

For literal `src` values under `public/`, the production build discovers `responsive: true`, inspects the source dimensions and requests deterministic WebP variants using the framework width policy. The generated variants are recorded in `vx.assets.json`; the runtime resolves the matching manifest entry into `srcset` without modifying Visual sizing.

When the same local Image requests `placeholder: "blur"`, the build also generates a tiny low-quality WebP placeholder and stores it as a bounded data URI in the responsive-image manifest entry. The client applies it only during the Image loading state; it is generated from the source asset and does not require application JavaScript to decode or analyze the image.

Dynamic expressions and remote URLs are deliberately not guessed by build-time discovery. They remain ordinary image sources until an explicit remote-image policy/optimizer is configured by a future resource-policy layer.

## Advanced explicit transforms

`build.assets.responsiveImages` remains available when the application needs an explicit transform matrix or wants to override the automatically discovered request:

```ts
export default defineConfig({
  build: {
    assets: {
      responsiveImages: [
        {
          source: 'public/images/hero.png',
          widths: [640, 960, 1440],
          formats: ['avif', 'webp'],
          quality: 82
        }
      ]
    }
  }
});
```

An explicit entry for the same source takes precedence over automatic discovery. Public configuration accepts `avif`, `webp`, `png`, and `jpeg`. Widths must be positive safe integers and `quality` must be between 1 and 100.

Generated variants are emitted under `/assets/images/` with width and content hash in the filename and are recorded in the `responsiveImages` section of `vx.assets.json` together with source metadata where available.

## Intrinsic dimensions versus Visual layout

The image pipeline may provide source width and height to the runtime so it can emit/complete native intrinsic dimensions and reduce layout shift. Those dimensions do not define the rendered size of the widget.

Rendered width, height, max width, object fit, object position and corners belong to Visual:

```vx
#view
  Image @product {
    src: "/images/product.png"
    alt: "Product"
    intrinsicWidth: 1600
    intrinsicHeight: 900
  }

  @product {
    width: fill
    maxWidth: 800
    objectFit: cover
    objectPosition: center
    corner: lg
  }
#end view
```

For automatically discovered local assets, `intrinsicWidth`/`intrinsicHeight` normally do not need to be written manually because the asset manifest already contains the inspected dimensions.

## Resizing behavior

The official transformer resizes with `fit: inside` and `withoutEnlargement: true`. Asking for a width larger than the source therefore does not intentionally upscale the source image.

## Srcset utility

`responsiveSrcSet()` converts manifest variants into width-descriptor `srcset` text for a selected format. The Image runtime performs the equivalent manifest resolution automatically for `responsive: true` local images.
