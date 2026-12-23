# Responsive styling and conditions

Visual uses `when` inside a role to express interaction states and environment queries.

```vx
@control {
  surface: primary

  when hover {
    surface: primaryHover
  }

  when focusVisible {
    outline: focus
  }

  when viewport(min: lg) {
    width: dialog
  }
}
```

## Current conditions

The compiler currently recognizes 25 condition names:

- interaction/state: `hover`, `pressed`, `focus`, `focusVisible`, `disabled`, `selected`, `checked`, `expanded`, `invalid`, `loading`;
- color/motion/preferences: `dark`, `light`, `motion`, `contrast`, `forced`, `reducedData`;
- layout/media: `viewport`, `container`, `orientation`, `pointer`, `print`, `screen`, `hoverNone`, `coarsePointer`, `hdr`.

## Selector conditions

Interaction states lower to pseudo-classes, ARIA selectors, and/or VX state markers. For example, `disabled` handles both `:disabled` and `[aria-disabled="true"]`; `loading` also recognizes `aria-busy` and the VX state marker.

## Media conditions

`dark`, `light`, motion, orientation, contrast, pointer, print, screen, forced colors, HDR, and data preference lower to media queries.

## Viewport and container queries

```vx
when viewport(min: md, max: xl) { ... }
when container(min: 40rem) { ... }
```

Breakpoint names first consult the configured Design System breakpoints. Built-in aliases `xs`, `sm`, `md`, `lg`, `xl`, and `2xl` are available. Bare numeric values become pixels; explicit CSS lengths are preserved.

A structural role automatically causes its generated selector to receive `container-type: inline-size`, and the explicit `@container` built-in role can configure container name/type.

Dynamic reactive properties are currently forbidden inside `when` blocks.
