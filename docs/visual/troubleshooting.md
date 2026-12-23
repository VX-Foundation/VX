# Visual troubleshooting

## The page looks like unstyled HTML

Check whether the document contains emitted CSS links. In development, the VX foundation and generated Visual stylesheet should be present, plus configured `styles.files`. In production, confirm the adapter serves the emitted CSS assets. Styling must also work on `hydration: none` routes.

## `VX_VISUAL_UNKNOWN_ROLE`

The role is not available from the compiler catalog, active Design System, named Visual-module imports, or local declarations. If it lives in `*.visual.vx`, import it by name in `#script`.

## Imported Visual role is private/missing

The styling module must declare `export @role`. Named imports only expose exported Visual roles.

## A file expected to be a Visual module is treated as a component

A Visual module must have no widget tree, at least one exported role, and all top-level roles must be exported. A mixed `#view` with widgets or non-exported roles is a component module.

## Two roles cannot be attached

VX allows one structural and one semantic role. If both roles are semantic, create a meaningful composed semantic role. If both are structural, choose one structural capability and configure it through arguments/properties.

## A reactive value works in the base role but fails inside `when`

This is expected today. Dynamic state properties are rejected. Keep reactive choice in the base property or represent the state through native/ARIA/VX state conditions.

## A property is rejected as unsafe

Prefer the typed Visual vocabulary. If the CSS is intentionally outside it, use the explicit quoted `css { "..." }` escape hatch and treat that code as manually audited CSS.

## Static CSS path is rejected

`styles.files` must resolve to an existing regular non-symlink file inside the project root.

## Design-system token does not work for a property

Check the token kind and the property's accepted token kinds. Visual preserves Design System token typing and rejects incompatible uses.
