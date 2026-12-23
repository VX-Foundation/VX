# Roles and attachment

Roles are the main semantic unit of Visual. They describe intent that the compiler can validate, merge, and lower.

## Structural roles

The compiler owns these structural names:

`grid`, `row`, `column`, `stack`, `scroll`, `overlay`, `center`, `flow`, `cluster`, `wrap`, `sidebar`, `split`, `masonry`, `container`, `layer`, and `region`.

Structural roles are capabilities. They are attached directly to container widgets and may expose typed arguments.

```vx
View @grid(min: 18rem, gap: lg) { ... }
```

A structural role cannot be attached to a compiler-known leaf primitive.

## Semantic roles

Built-in semantic roles include contracts such as `@page`, `@card`, `@primary`, `@field`, `@navigation`, `@dialog`, and `@code`. Applications can also declare local semantic roles and import semantic roles from compiled Visual modules or a Design System.

```vx
Button("Save") @primary
```

Some semantic roles contribute accessibility semantics. For example, the runtime maps roles such as `navigation`, `toolbar`, `dialog`, `loading`, `link`, and `title` to relevant ARIA/native semantics when needed.

## Attachment rules

A widget may have:

- zero or one structural role;
- zero or one semantic role.

Duplicate attachment is an error. Attaching interaction-oriented semantic roles to non-interactive primitives or text roles to non-text primitives can produce warnings.

The canonical `/visual/roles` reference is generated from `packages/compiler/src/visual/catalog.ts` and lists current defaults, arguments, states, and extra CSS.
