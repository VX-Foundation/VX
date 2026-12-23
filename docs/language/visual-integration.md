# Language integration with Visual

Visual is embedded in the `#view` language through role attachment and top-level role declarations. It is not a separate `#style` block.

```vx
#view
  View @grid(min: 240, gap: lg) @catalog {
    Text("Item") @muted
  }

  @surfaceBase {
    surface: raised
  }

  @catalog uses @surfaceBase, @card {
    inset: xl

    when viewport(max: md) {
      inset: md
    }
  }
#end view
```

The language parser records role uses, named arguments, composition, properties, conditions, keyframes, pseudo-elements, relational selectors, and the explicit raw-CSS escape hatch. The compiler's Visual analyzer then validates role categories/properties/tokens and lowers to scoped CSS plus dynamic runtime properties.

Visual modules use `export @role { ... }` at top level and are imported by name. See `/visual` for the complete styling contract.
