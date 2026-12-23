# Visual color system

Color in Visual can come from VX's built-in palette/semantic vocabulary or from a configured Design System.

```vx
@banner {
  surface: sapphire-50
  color: sapphire-900
  border: sapphire-200
}
```

The compiler resolves color-oriented properties such as `surface`, `tone`, `color`, `border`, gradient fields, outlines, shadows, and related values through the Visual property lowering contract.

## Semantic versus literal styling

Prefer semantic intent such as `surface: raised`, `tone: muted`, `surface: primary`, or design-system token references when the style represents product meaning. Palette values are appropriate when the design intentionally names a fixed palette step.

## Theme projection

Design-system theme tokens are emitted as CSS custom properties and can change under `data-vx-mode`. This keeps a compiled role stable while the active theme changes.

## Accessibility

The Visual compiler validates property vocabulary and token compatibility; it does not currently perform an automatic import-time contrast policy for arbitrary token pairs. Runtime/testing accessibility utilities exist elsewhere in VX. Do not describe the Visual compiler as guaranteeing WCAG contrast for every color combination.

See `/project/color-system` for the separate palette and semantic color reference.
