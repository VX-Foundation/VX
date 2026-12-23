# View Language and Visual IR

`#view` contains native widgets, imported component uses, property/event bindings, content/part bindings, `if`, `when/is`, keyed collections, and top-level Visual roles.

Visual roles are compiler-owned intent. Visual modules export roles with `export @role`. Native styling does not use a current `#style` block. Static/global CSS is configured separately through the project `styles.files` contract documented in `/visual` and `/configuration`.

Control flow includes `if/else if/else`, closed pattern matching with `when/is`, and explicitly keyed collections with optional `loading`, `empty`, and `error` branches. Structural transitions use `transition(expression)`.

Visual resolution validates role categories, properties, conditions, tokens, assets, dynamic/static modes, pseudo-elements, relational selectors, and the explicit raw-CSS escape hatch before emitting scoped CSS/runtime properties.
