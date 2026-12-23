# Images, intrinsic dimensions, and layout stability

VX keeps **media metadata** separate from **Visual layout**. An image can have intrinsic source dimensions used by the browser to reserve aspect-ratio space while its rendered size remains entirely controlled by the Visual system.

## Local images discovered by the asset pipeline

For a literal local `Image` source under `public/` with `responsive: true`, the production build inspects supported source formats and records source metadata in `vx.assets.json`. When width and height are available, the Image runtime can use those values as native intrinsic dimensions without turning them into Visual sizing.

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

If `/images/hero.png` is inspected as `1600 × 900`, the browser can receive native image dimensions equivalent to:

```html
<img width="1600" height="900" ...>
```

Those attributes describe the source aspect ratio and layout reservation. They do **not** mean that the rendered image is 1600 pixels wide. The `@hero` Visual block remains authoritative for rendered width, height, fit, position, corners, breakpoints, and other presentation.

## Explicit intrinsic dimensions

Use `intrinsicWidth` and `intrinsicHeight` when the source metadata is not available automatically but the application knows the dimensions:

```vx
#script
  prop product: Object
#end script

#view
  Image @product {
    src: product.image
    alt: product.name
    intrinsicWidth: 1600
    intrinsicHeight: 900
  }

  @product {
    width: fill
    maxWidth: 800
    objectFit: contain
  }
#end view
```

`intrinsicWidth` and `intrinsicHeight` lower to native `<img width>` and `<img height>` semantics. They are not aliases for Visual `width` and `height`.

## What belongs to Image and what belongs to Visual

Use the Image widget for media/resource behavior:

- `src` and `alt`;
- `decorative`;
- `intrinsicWidth` / `intrinsicHeight`;
- `responsive` and `sizes`;
- `placeholder`;
- `loading` and `decoding`;
- `priority`;
- `crossOrigin` / `referrerPolicy`;
- `fallbackSrc`.

Use Visual for presentation and layout:

- rendered `width` / `height` and min/max sizing;
- `objectFit` and `objectPosition`;
- `corner`;
- responsive viewport/container conditions;
- spacing, borders, opacity, transforms, and other visual properties.

Do not write Visual-only properties directly on `Image`. The compiler treats unknown widget properties as diagnostics rather than silently creating a second styling system.

## Responsive optimization is explicit

Simply placing an image in `public/` does not create responsive variants. The automatic local path is activated by the Image contract:

```vx
Image {
  src: "/images/product.png"
  alt: "Product"
  responsive: true
}
```

`build.assets.responsiveImages` remains the advanced explicit transform configuration when an application needs a custom width/format matrix or wants to override the automatically discovered request.

`responsive: true` controls **asset selection**; Visual conditions control **layout and appearance**. These are intentionally separate responsibilities.

Dynamic expressions and remote URLs are not fetched or guessed by this local discovery path. Remote optimization requires an explicit resource/origin policy rather than turning the build into an unrestricted network fetcher.
