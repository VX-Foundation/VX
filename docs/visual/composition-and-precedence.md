# Role composition and precedence

A semantic role can reuse other compatible semantic roles with `uses`.

```vx
@productCard uses @card {
  gap: lg
  border: subtle
}
```

Multiple composed roles can be listed at a declaration site when they are compatible. Duplicate composition and cycles are rejected.

## Structural composition is explicit

Visual intentionally rejects hidden structural composition inside a semantic local role.

```vx
// Rejected: @grid is structural.
@catalogCard uses @grid {
  surface: raised
}
```

Instead attach the structural role to the widget:

```vx
View @grid(columns: 3) @catalogCard { ... }
```

This keeps layout capability visible at the view node.

## Source precedence

The resolver materializes roles in this order:

1. compiler built-in defaults;
2. configured Design System roles;
3. imported compiled Visual-module roles;
4. local role declarations in the consuming file.

Later properties replace earlier properties with the same Visual property name. States with the same resolved condition are merged, and later properties inside that condition replace earlier properties during property resolution.

## Cycles

Cycles such as `@a uses @b` and `@b uses @a` produce `VX_VISUAL_ROLE_CYCLE`. The compiler does not attempt best-effort CSS output from a cyclic styling graph.
