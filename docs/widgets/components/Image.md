# Image

Image is a media widget lowered to `<img>` in client and SSR output.

## Canonical public contract

```vx
#script
  prop src: String
  prop alt: Optional<String> = ""
  prop decorative: Optional<Bool> = false
  prop intrinsicWidth: Optional<Int>
  prop intrinsicHeight: Optional<Int>
  prop optimize: Optional<Bool> = false
  prop quality: Optional<Int> = 75
  prop responsive: Optional<Bool> = false
  prop sizes: Optional<String>
  prop placeholder: Optional<String> = "none"
  prop loading: Optional<String> = "lazy"
  prop decoding: Optional<String> = "async"
  prop priority: Optional<String> = "auto"
  prop crossOrigin: Optional<String>
  prop referrerPolicy: Optional<String>
  prop fallbackSrc: Optional<String>
  prop load: Optional<Event<Void>>
  prop error: Optional<Event<Void>>
#end script
```

## Metadata

| Field | Value |
|---|---|
| Category | `media` |
| Native element | `<img>` |
| Call property | none |
| Groups | `media` |
| Runtime defaults | `{"loading":"lazy","decoding":"async"}` |

## Properties

| Name | Type | Default | Required |
|---|---|---|---|
| `src` | `String` | — | yes |
| `alt` | `Optional<String>` | `""` | no |
| `decorative` | `Optional<Bool>` | `false` | no |
| `intrinsicWidth` | `Optional<Int>` | — | no |
| `intrinsicHeight` | `Optional<Int>` | — | no |
| `optimize` | `Optional<Bool>` | `false` | no |
| `quality` | `Optional<Int>` | `75` | no |
| `responsive` | `Optional<Bool>` | `false` | no |
| `sizes` | `Optional<String>` | — | no |
| `placeholder` | `Optional<String>` | `"none"` | no |
| `loading` | `Optional<String>` | `"lazy"` | no |
| `decoding` | `Optional<String>` | `"async"` | no |
| `priority` | `Optional<String>` | `"auto"` | no |
| `crossOrigin` | `Optional<String>` | — | no |
| `referrerPolicy` | `Optional<String>` | — | no |
| `fallbackSrc` | `Optional<String>` | — | no |

## Events and outputs

| Name | Payload |
|---|---|
| `load` | `Void` |
| `error` | `Void` |

## Content regions

| Name | Cardinality | Required |
|---|---|---|
| — | — | — |

## Usage shape

```text
#view
  Image @productImage {
    src: "/images/product.png"
    alt: "Product"
    responsive: true
    placeholder: "blur"
  }

  @productImage {
    width: fill
    maxWidth: 800
    objectFit: cover
    objectPosition: center
    corner: lg
  }
#end view
```

## Current framework boundary

- Direct canonical lowering uses the generated native-element contract; internal prototype `#view` code in a primitive source is not automatically mounted as a component implementation.
- Registry types/defaults/required flags are public contract metadata; current native-widget analysis strongly validates names/scope but not every type/required rule with custom-component structural assignability.
- Event names are public contracts, but only the runtime-normalized/native event paths actually fire automatically; higher-level semantic outputs require an implementation that dispatches them.

## Production guidance

- Prefer Image over recreating its <img> contract through an untyped wrapper.
- `intrinsicWidth`/`intrinsicHeight` are native media dimensions for layout stability; rendered width/height, fit, position, and corners belong to Visual.
- For a literal local `public/` source, `responsive: true` opts into build-time responsive variants and `placeholder: "blur"` can emit a tiny build-generated placeholder; dynamic/remote sources are not guessed by this local discovery path.
- Use Visual roles for appearance and layout instead of introducing independent widget-specific CSS maps.
- Bind only documented properties and events; unknown inputs are compiler diagnostics.
- Cover normal, loading, empty, error, disabled, and reduced-motion behavior when relevant.
- Provide a meaningful accessible name.
- Verify keyboard-only operation and visible focus.
- Test invalid, disabled, loading, and empty states where supported.
- Use alt text for informative images and decorative: true only for decoration.
- Keep property values deterministic between server and client.
- Avoid unnecessary client hydration for static output.
- Dispose event, observer, timer, and subscription ownership when the widget leaves the tree.
