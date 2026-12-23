# Token typing and generated contracts

VX currently provides semantic token-kind information to the Visual compiler.

## What exists

`toVisualDesignSystem()` emits:

```ts
tokenKinds: Record<string, DesignTokenKind>
```

alongside resolved token values.

The Visual compiler can use the design-system contract to reject incompatible token usage. This is semantic type checking.

## What does not exist

The current Design Systems subsystem does not expose `vx design:types` and does not generate a dedicated token-name `.d.ts` contract such as `.vx/generated/design-system.d.ts`.

Other TypeScript generation in the `.vx` compiler must not be described as design-token type generation.
