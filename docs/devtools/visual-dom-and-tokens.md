# Visual, DOM, CSS, tokens, and source inspection

The Visual inspector connects a selected live DOM node to VX widget markers, Visual roles/state, computed VX tokens, matching accessible CSS rules, and `.vx` source metadata.

## Element picker

The picker searches the composed event path for a VX-managed HTMLElement and prefers nodes carrying `data-vx-source` or `data-vx-widget`.

While hovering, DevTools draws a Shadow-DOM-owned outline using `getBoundingClientRect()`. The application element itself is not restyled.

## Selected-node information

For a selected source ID, DevTools can report:

```text
DOM element
widget marker
semantic Visual role
layout role
state marker
.vx file + line + column
resolved VX tokens
matching VX CSS
```

The exact fields depend on which compiler/runtime markers and manifest records exist for the node.

## Resolved tokens

`resolvedVisualTokens(element)` reads the element's computed style and returns non-empty custom properties whose names start with:

```text
--vx-
```

This means the inspector shows **resolved computed token values on the selected element**, not merely the token declarations that exist somewhere in a Design System source file.

## Matching CSS rules

`matchedCSSRules(element)` traverses browser-accessible stylesheets, tests CSSStyleRule selectors with `element.matches()`, and returns matching declarations. The overlay then focuses the Visual presentation on VX-specific rules/selectors and declarations using VX variables.

The inspector does not bypass browser CSSOM restrictions. A cross-origin stylesheet whose rules the browser refuses to expose is skipped.

## Source mapping boundary

The mapping relies on compiler-owned `data-vx-source` IDs and the development manifest's source locations. It is therefore more precise than trying to reverse-engineer `.vx` source from generated class names alone.

It is still an observational development source map. Browser extensions, third-party DOM replacement, or DOM nodes not owned by VX may not have a `.vx` source mapping.
