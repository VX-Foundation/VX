# React, Vue, and Svelte interoperability

VX supports **external islands** for local React, Vue, and Svelte components. React ownership has moved to the official optional `@vx-foundation/react` package in Phase 4; Vue and Svelte remain on the legacy integration path until their extraction phases. VX does not parse external framework source as `.vx`, and Pure VX applications do not require external framework runtimes.

The intended boundary is:

```text
.vx source
   |
   +-- explicit .tsx/.jsx import --> React adapter --> native React/Vite toolchain
   +-- explicit .vue import      --> Vue adapter   --> native Vue/Vite toolchain
   +-- explicit .svelte import   --> Svelte adapter--> native Svelte/Vite toolchain
   |
   +-- External host remains owned by VX
```

## Basic usage

Use an explicit local framework extension and render the imported binding through the official `External` widget.

```vx
#script
  import Reviews from "./Reviews.tsx"
  import Chart from "./Chart.vue"
  import Chat from "./Chat.svelte"
  prop product: Object
  prop sales: Array
  prop room: Object
  action selectReview(event) { }
#end script

#view
  External @reviews {
    component: Reviews
    props: {
      productId: product.id
    }
    client: "visible"
    selected => selectReview($event)
    Text("Loading reviews...")
  }

  External {
    component: Chart
    props: {
      series: sales
    }
    client: "idle"
  }

  External {
    component: Chat
    props: {
      roomId: room.id
    }
    client: "interaction"
  }

  @reviews {
    width: fill
    minHeight: 320
  }
#end view
```

`Reviews`, `Chart`, and `Chat` are external component handles. They are **not** VX widgets and cannot be rendered directly as `Reviews { ... }`. The explicit `External` boundary keeps ownership, serialization, hydration, and tooling auditable.

## Framework detection

VX currently recognizes explicit local or configured path-alias imports ending in:

| Source | Framework |
| --- | --- |
| `.tsx` | React |
| `.jsx` | React |
| `.vue` | Vue |
| `.svelte` | Svelte |

Use the extension in the `.vx` import. Extensionless external-framework imports are not inferred by this contract.

Named imports from external component source are not supported by the `.vx` external-component boundary. Export the component as the source file default export and use a default import.

## Toolchain ownership

VX discovers only external components reachable from route-owned `.vx` graphs. An unused `.tsx`, `.vue`, or `.svelte` file under `src/` does not activate its framework or enter the external-island graph.

When a reachable external component is found, the browser build/dev server loads the matching native Vite integration **from the application project**:

| Framework | Application runtime | Native Vite integration |
| --- | --- | --- |
| React | `@vx-foundation/react` (owns `react` + `react-dom`) | integration-owned `@vitejs/plugin-react` |
| Vue | `vue` | `@vitejs/plugin-vue` |
| Svelte | `svelte` | `@sveltejs/vite-plugin-svelte` |

Missing runtime/toolchain packages fail with `VX_EXTERNAL_RUNTIME_MISSING` or `VX_EXTERNAL_TOOLCHAIN_MISSING`. VX does not silently download or vendor framework runtimes.

The server build does not load those browser framework plugins merely because an external island exists. External source remains below an SSR island boundary until its native browser toolchain is required.

## `External` contract

The native widget contract is:

```vx
External {
  component: ExternalComponent
  props: { ... }
  client: "visible"
  eventName => handler($event)
  OptionalVXFallback(...)
}
```

`component` must refer to a recognized external-framework default import.

`props` defaults to an empty object and crosses a strict serializable boundary.

`client` defaults to `visible` and accepts:

| Strategy | Behavior |
| --- | --- |
| `load` | Mount as soon as the VX client reaches the island. |
| `idle` | Prefer an idle callback, with a timer fallback. |
| `lazy` | Deferred timer/idle scheduling. |
| `visible` | Mount when the host becomes visible; mount immediately if IntersectionObserver is unavailable. |
| `interaction` | Mount on the first relevant user interaction. |
| `none` | Do not mount a framework runtime. The VX fallback/host remains static. |

An event binding is invalid when `client: "none"` because no external runtime exists to produce the event.

## Props boundary

External props are deliberately JSON-shaped. VX accepts:

- `null`;
- strings;
- booleans;
- finite numbers;
- arrays containing serializable values;
- plain objects containing serializable values.

VX rejects:

- functions;
- `undefined` values;
- symbols;
- bigint values;
- non-finite numbers;
- DOM values;
- class instances;
- circular structures;
- reserved prototype keys.

The boundary also enforces depth/item budgets. This contract keeps server serialization and client activation deterministic and prevents arbitrary runtime handles from leaking across the island boundary.

## Events

Functions do not belong in `props`. External events use a separate VX bridge:

```vx
External {
  component: Reviews
  props: {
    productId: product.id
  }
  selected => selectReview($event)
}
```

The bridge exposes the event to the framework component as the conventional callback prop `onSelected`.

For example, a React component can accept:

```tsx
export default function Reviews(props: {
  productId: string
  onSelected?: (reviewId: string) => void
}) {
  // ...
}
```

The same callback-prop boundary is used by the Vue and Svelte adapters. A serialized prop cannot also define `onSelected` when the VX island declares `selected => ...`; that conflict fails with `VX_EXTERNAL_EVENT_PROP_CONFLICT`.

## Visual ownership and CSS

Visual applies to the VX-owned external host, not to the framework-owned subtree:

```vx
External @analyticsChart {
  component: Chart
  props: { series: sales }
}

@analyticsChart {
  width: fill
  minHeight: 400
  corner: lg
}
```

Ownership remains:

```text
VX Visual
   |
   v
<div data-vx-external-*>
   |
   +-- React/Vue/Svelte owns this subtree
```

CSS imported by a React, Vue, or Svelte component remains owned and transformed by that framework's native toolchain. VX can account for the external module in its build/dev graph, but it does not reinterpret external CSS as VX Visual.

## SSR and hydration

VX owns SSR routing and the external-island boundary. The server-generated `.vx` module does **not** import or execute React, Vue, or Svelte source.

For an active external island, SSR emits the VX host/fallback plus the island registration metadata. The browser then resolves the generated framework adapter and mounts the native component according to `client`.

This release does not claim arbitrary unified React/Vue/Svelte SSR trees inside one VX render tree. Native external server rendering can be added later through explicit adapter contracts without weakening the current boundary.

`client: "none"` keeps the external host/fallback static and does not mark that boundary interactive by itself.

## Updates

Reactive VX values used in `props` update the mounted external island.

- React updates the existing root with a new element/props.
- Vue updates the reactive root props owned by the adapter.
- Svelte uses an explicit updater when available, supports legacy `$set` when exposed, and the generated Svelte 5 wrapper otherwise uses a deterministic remount fallback for VX-driven prop updates.

The Svelte remount fallback resets component-local Svelte state. Components that require stable local state across frequent VX prop updates should design an explicit Svelte update contract rather than relying on remount behavior.

## Routing

VX Router remains the owner of application routes, layouts, loading/error boundaries, metadata, cache, navigation, and preloading.

Supported composition keeps VX Router as the owner of `/product` with a React reviews island, `/analytics` with a Vue chart island, and `/support` with a Svelte chat island.

The automatic external-island feature is not mixed ownership of browser history by React Router, Vue Router, or another router. A separately encapsulated third-party application can still manage its internal navigation below its boundary, but VX does not merge router semantics.

## HMR

External framework source remains owned by its native Vite plugin during development. The VX HMR hook deliberately does not filter or replace native HMR module handling for `.tsx`, `.jsx`, `.vue`, or `.svelte` sources.

VX reports the update to DevTools as a native-toolchain external-island event while allowing the framework plugin to perform its normal refresh/update lifecycle.

## DevTools

Reachable external components appear in the VX development manifest as `kind: "interop"` with:

- framework;
- source file;
- native-toolchain ownership;
- source size;
- external island runtime state.

The Hydration inspector distinguishes external islands from native VX islands and runtime metrics include `hydration.external-island` timing.

Bundle inspection can explain that a module was included because a reachable `.vx` component declared an `External` boundary. It does not pretend external CSS or compressed final framework output is owned by the VX compiler.

## Diagnostics

Important diagnostics include:

- `VX_EXTERNAL_BOUNDARY_REQUIRED` — an external component was used like a native VX widget;
- `VX_EXTERNAL_DEFAULT_IMPORT_REQUIRED` / `VX_EXTERNAL_NAMED_IMPORT_UNSUPPORTED` — unsupported import shape;
- `VX_EXTERNAL_COMPONENT_REQUIRED` — `External` has no component;
- `VX_EXTERNAL_COMPONENT_IMPORT` — `component` is not a recognized external binding;
- `VX_EXTERNAL_CLIENT_STRATEGY` — unsupported hydration strategy;
- `VX_EXTERNAL_EVENT_DISABLED` — event binding used with `client: "none"`;
- `VX_EXTERNAL_EVENT_PROP_CONFLICT` — serialized props collide with a bridged event callback;
- `VX_EXTERNAL_RUNTIME_MISSING` — required framework runtime is missing;
- `VX_EXTERNAL_TOOLCHAIN_MISSING` — required native Vite plugin is missing;
- `VX_EXTERNAL_TOOLCHAIN_INVALID` — resolved native plugin does not expose its expected factory.

## Security and reproducibility

VX canonicalizes external local source paths through the component resolver and keeps them inside the configured component/module boundary. External source content participates in component revision fingerprints, so edits invalidate the relevant VX render revision even though the native framework remains responsible for compiling that source.

No broad `import.meta.glob` is generated for React/Vue/Svelte files. The browser entry contains virtual loaders only for external components that are reachable from the current VX route/component graph.

## Lower-level adapter API

The lower-level `@vx-foundation/interop` package remains public for advanced integrations:

- `createReactIsland()`;
- `createVueIsland()`;
- `createSvelteIsland()`;
- `defineFrameworkElement()`;
- external serialization/strategy contracts.

Application `.vx` code normally does not need to call those APIs directly. The `External` widget and generated adapters are the high-level path.

## Current intentional limits

The first automatic-island contract intentionally does not provide:

- a VX compiler for TSX, Vue SFC, or Svelte source;
- named framework-component imports through `.vx`;
- extensionless framework inference;
- arbitrary package/bare-specifier framework component imports through `External`;
- Visual styling inside the external framework subtree;
- unified arbitrary multi-framework SSR trees;
- mixed router ownership;
- automatic framework package installation;
- cross-boundary function/object-handle props.

These are boundaries, not accidental gaps. Future integrations should extend explicit adapter/tooling contracts instead of making the VX compiler own four languages.
