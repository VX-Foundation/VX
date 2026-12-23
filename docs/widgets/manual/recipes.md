# Widget recipes

## Accessible action

```vx
#script
  state saving: Bool = false
  action save() { }
#end script

#view
  Button("Save changes") @primaryAction {
    disabled: saving
    click => save()
  }

  @primaryAction {
    surface: raised
  }
#end view
```

## Labeled responsive image

Image resource behavior belongs to the widget; rendered sizing and appearance belong to Visual.

```vx
#view
  Image @profilePhoto {
    src: "/images/profile.webp"
    alt: "Profile photo"
    responsive: true
    placeholder: "blur"
  }

  @profilePhoto {
    width: 320
    height: 320
    objectFit: cover
    corner: full
  }
#end view
```

For a literal local `public/` source, `responsive: true` lets the production asset pipeline inspect the source, create responsive candidates, and provide intrinsic dimensions when available. The Visual block still owns the rendered `320 × 320` presentation.

## Image with explicit intrinsic metadata

Use explicit intrinsic dimensions when the source is dynamic or its metadata cannot be discovered at build time:

```vx
#script
  prop product: Object
#end script

#view
  Image @productImage {
    src: product.image
    alt: product.name
    intrinsicWidth: 1600
    intrinsicHeight: 900
    loading: "lazy"
    priority: "auto"
    fallbackSrc: "/images/product-fallback.png"
  }

  @productImage {
    width: fill
    maxWidth: 800
    objectFit: contain
  }
#end view
```

`intrinsicWidth`/`intrinsicHeight` reserve native image aspect-ratio space; they are not Visual width/height.

## Decorative image

```vx
#view
  Image {
    src: "/images/flourish.svg"
    decorative: true
  }
#end view
```

## Secure external link

```vx
#view
  Link("Open documentation") {
    href: "https://example.com/docs"
    target: "_blank"
  }
#end view
```

The runtime hardens the `_blank` relation.

## Form field with errors

Use stable field names and the form controller/FieldError/ErrorSummary integration rather than manually constructing unrelated error IDs.
