# Contrast and accessibility

VX can enforce token-pair contrast during `designSystemProvider` import. Checks run after token references are resolved and before a provider result is accepted by the build/watch pipeline.

```ts
export default defineConfig({
  designSystemProvider: {
    format: 'dtcg',
    path: './design/tokens.json',
    name: 'acme-design',
    version: '1.0.0',
    contrast: [
      { foreground: 'color.text', background: 'color.surface', level: 'aa' },
      { foreground: 'color.muted', background: 'color.surface', minimumRatio: 3 }
    ]
  }
})
```

## Policy

Each check names two resolved `color` tokens. `level` accepts:

- `aa-large` → 3:1;
- `aa` → 4.5:1 (the default);
- `aaa` → 7:1.

`minimumRatio` accepts an explicit ratio from 1 through 21 and is mutually exclusive with `level`.

A failing pair stops import with `VX_DESIGN_CONTRAST_FAILED` and identifies both token names, the measured ratio, and the required ratio. Missing tokens and non-color token kinds are rejected explicitly as configuration errors.

## Supported color forms

The policy engine validates opaque `#rgb`, `#rrggbb`, `#rrggbbaa` (when alpha is `ff`), `rgb()/rgba()` with opaque alpha, and `color(srgb ...)`. Semi-transparent colors are rejected because a deterministic contrast ratio requires a known compositing background.

## Component accessibility

Design System IR separately models component accessibility contracts through `role`, `accessibleName`, `focus`, and `keyboard`. Provider-stage token contrast does not replace rendered accessibility testing: dynamic content, opacity introduced by components, images, overlays, and runtime state still require product-level accessibility audits.
