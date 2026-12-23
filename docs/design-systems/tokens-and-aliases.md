# Tokens, references, and aliases

A token may be a primitive, a reference, or a typed definition.

```ts
tokens: {
  'color.brand': {
    kind: 'color',
    value: '#3366ff',
    description: 'Primary brand'
  },

  'color.action': {
    kind: 'color',
    value: { ref: 'color.brand' }
  }
}
```

## Explicit aliases

Top-level aliases share the token namespace:

```ts
aliases: {
  'color.primary': 'color.brand'
}
```

Alias collisions are invalid.

## Resolution

References are resolved after base tokens, selected theme overrides, and selected variant overrides are merged.

The resolver detects missing references, cycles, token-kind conflicts, and invalid selections.

```text
a -> b
b -> c
c -> a
```

is rejected.

## Semantic provenance

A resolved token includes a `source` string identifying semantic origin such as a base token, theme, variant, or alias.

This source is not a physical source-map location. Current providers do not preserve external file line/column for each token.
