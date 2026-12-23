# Properties and values

Visual does not accept arbitrary property names as if they were CSS. The current compiler registry contains **179 supported properties**. Unknown names produce `VX_VISUAL_UNKNOWN_PROPERTY`.

```vx
@card {
  surface: raised
  inset: lg
  corner: xl
  elevation: sm
}
```

## Typed vocabulary

Properties are lowered by `visualPropertyToCss`. Some map directly to a CSS declaration, while others are compiler helpers or expand into multiple declarations. Examples include layout flow, spacing, insets, alignment, typography, color/surface, grid helpers, container settings, transitions, animation fields, filters, transforms, and resource-capable properties.

## Symbolic values

Visual supports framework symbolic values such as `md`, `fill`, `viewport`, `raised`, `muted`, or `heading.lg`. The property resolver maps known vocabulary to deterministic CSS.

Unknown identifiers in Visual expressions are intentionally treated as symbolic design values rather than JavaScript globals unless the identifier is a known reactive binding.

## Safe emission

Normal Visual properties reject values containing unsafe raw CSS structure that cannot be safely lowered. When a value is unsupported, the compiler reports `VX_VISUAL_UNSAFE_VALUE` instead of silently concatenating arbitrary CSS.

The explicit `css { "..." }` escape hatch is separate and should be used only when intentionally bypassing the typed Visual property vocabulary.

## Canonical reference

Use `/visual/properties` for the generated list of all 179 current property names, categories, CSS targets, examples, and guidance. That reference is generated directly from `packages/compiler/src/visual/properties.ts`.
