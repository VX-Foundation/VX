# VX styling architecture

VX has a native compiler-owned styling system named **Visual** plus an explicit static-CSS boundary. The complete authoring manual lives under [`docs/visual/`](./visual/README.md) and is published in `apps/docs` at `/visual`.

## Styling surfaces

VX supports three intentional styling surfaces:

1. **Component-local Visual** — local `@role` declarations inside the component's `#view`.
2. **Compiled Visual modules** — reusable `.vx` styling modules that contain only exported roles such as `export @card { ... }`. The `.visual.vx` suffix is a convention; the compiler classifies the module by its parsed contract. Consumers use named imports.
3. **Static stylesheets** — global CSS files registered through `styles.files` in `vx.config.ts`.

```ts
import { defineConfig } from '@vx-foundation/core';

export default defineConfig({
  styles: {
    mode: 'static',
    files: ['src/styles/fonts.css', 'src/styles/global.css']
  }
});
```

`StyleMode` currently supports only `static`. Each configured file must remain inside the project root and resolve to a regular non-symlink file.

## Compiled Visual modules

A reusable Visual stylesheet can be authored as a VX module:

```vx
// src/styles/cards.visual.vx
#view
export @productCard uses @card {
  gap: md
  corner: xl
  when hover { elevation: md }
}
#end view
```

A component imports the exported role by name:

```vx
#script
  import { productCard } from '../../styles/cards.visual.vx'
#end script

#view
  View @productCard {
    Text("Compiled reusable styling")
  }

  @productCard {
    gap: md
    corner: xl
  }
#end view
```

Visual modules do not render widgets and do not declare component props/outputs/content/parts. Their roles are resolved into the consuming component's Visual IR and final scoped CSS.

## CSS delivery

VX uses static build assets for compiler-generated static styling. In development, documents receive the framework foundation stylesheet, configured global styles, and a generated Visual stylesheet for the active graph. Client virtual components also expose their Visual CSS through virtual Vite CSS modules.

In production, Vite emits CSS assets consumed by SSR/static adapters. Styling therefore does not depend on hydration, including on routes with `hydration: none`.

Generated component JavaScript does not install compiler-generated `<style>` elements for static Visual properties. Reactive Visual properties are a different contract: client code updates only the affected inline CSS declarations through reactive effects, while SSR writes the current value into the rendered style map.

## Foundation baseline

VX emits a small foundation stylesheet that provides infrastructure defaults such as box sizing, document/body margins, inherited control typography, media sizing, and `#vx-app` minimum viewport height. It is not an application theme.

## Design Systems

A configured Design System projects into `VisualDesignSystem`, carrying typed roles, tokens, token kinds, modes, breakpoints, and verified assets. Visual then remains the single component-styling compiler path.

For provider acquisition, Tokens Studio/DTCG/Figma, plugin publication, trust, cache, lockfiles, and attestations, use [`docs/design-systems/`](./design-systems/README.md).

For the complete native styling language—roles, 167 properties, 25 conditions, compiled Visual modules, dynamic values, pseudos, selectors, raw CSS, SSR, HMR, diagnostics, and production behavior—use [`docs/visual/`](./visual/README.md).
