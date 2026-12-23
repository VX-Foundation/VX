# Themes, variants, and breakpoints

## Themes

Themes override the base token contract:

```ts
themes: {
  dark: {
    tokens: {
      'color.surface': {
        kind: 'color',
        value: '#0b0f17'
      }
    }
  }
}
```

A theme can declare `extends`. Theme chains are resolved in order and cycles are rejected.

## Variants

Variants are named axes with a default and explicit options:

```ts
variants: {
  density: {
    default: 'comfortable',
    options: {
      comfortable: { tokens: {} },
      compact: { tokens: {} }
    }
  }
}
```

When a variant axis is not explicitly selected, its declared `default` is used.

## Breakpoints

Breakpoints may be primitive values or token references:

```ts
breakpoints: {
  sm: '640px',
  content: { ref: 'layout.contentBreakpoint' }
}
```

Referenced breakpoints resolve against active token values; missing references fail.

## Visual modes

`toVisualDesignSystem()` projects declared themes into `VisualDesignSystem.modes`.
