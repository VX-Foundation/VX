# Scope, classes, and interoperability

Each compiled `#view` receives a deterministic Visual scope id derived from the source location. Widgets with roles receive generated class names based on that scope and node order.

Static role CSS targets those generated classes. This avoids relying on global author-selected class names for ordinary Visual styling.

## Explicit `class`

A widget may still declare a normal `class`/`className` property for interoperability. Literal custom class names are preserved alongside generated Visual class names.

Use custom classes when an external integration genuinely requires a CSS class. Do not recreate a utility-CSS system through long class strings when a Visual role can express the same product contract.

## Runtime markers

Client rendering can mark elements with:

- `data-vx-layout` for a structural role;
- `data-vx-role` for a semantic role;
- `data-vx-state` for explicit runtime state markers used by some condition selectors.

These markers support runtime semantics, diagnostics, and tooling. Generated class names remain the CSS ownership boundary for compiled static Visual.

## CSS scoping utility

`@vx-foundation/runtime/client` also exports `scopeCss(cssText, scopeId)` and `createCssModule(cssText, moduleId)` as generic runtime utilities. Those functions are not how the compiler scopes ordinary Visual roles; compiler scoping is performed during Visual resolution/code generation.
