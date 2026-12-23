# External

`External` is the official VX widget boundary for local React, Vue, and Svelte islands. It keeps the host node, Visual role, scheduling, serialization, SSR boundary, DevTools identity, and cleanup under VX ownership while delegating the subtree to the framework's native toolchain.

```vx
#script
  import Reviews from "./Reviews.tsx"
  prop product: Object
  action selectReview(event) { }
#end script

#view
  External @reviews {
    component: Reviews
    props: { productId: product.id }
    client: "visible"
    selected => selectReview($event)
    Text("Loading reviews...")
  }

  @reviews {
    width: fill
    minHeight: 320
  }
#end view
```

## Properties

- `component` — required recognized default import from `.tsx`, `.jsx`, `.vue`, or `.svelte` source.
- `props` — optional strict serializable plain-object payload; defaults to `{}`.
- `client` — optional activation strategy; defaults to `visible` and accepts `load`, `lazy`, `idle`, `visible`, `interaction`, or `none`.

## Content

Default content is optional and acts as VX-owned fallback/host content before an active external island mounts. With `client: "none"`, that content remains static.

## Events

External event names use normal VX event-binding syntax and cross a dedicated callback bridge rather than `props`:

```vx
selected => selectReview($event)
```

`selected` is exposed to the external component as `onSelected`. Event bindings are invalid with `client: "none"`.

## Visual

Visual applies to the `External` host only. It does not cross into React/Vue/Svelte DOM.

For the complete toolchain, SSR, security, HMR, routing, and limitations contract, see `docs/MULTI_FRAMEWORK_INTEROP.md`.
