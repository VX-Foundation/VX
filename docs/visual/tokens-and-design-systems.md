# Tokens and Design Systems

Visual is the consumer-facing projection target for VX Design Systems. A validated external or inline Design System is converted to `VisualDesignSystem` before the Visual compiler resolves component roles.

```text
Design System IR
      │
      ▼
VisualDesignSystem
      │
      ├─ roles
      ├─ tokens + tokenKinds
      ├─ modes
      ├─ breakpoints
      └─ verified assets
      │
      ▼
Visual resolver
```

## Tokens

A Visual property can reference a design-system token when the token kind is compatible with that property. The compiler preserves the exact token name and `DesignTokenKind` through `VisualResolvedProperty`.

Invalid token/property combinations produce diagnostics rather than losing the token kind during projection.

## CSS custom properties

Base design tokens are emitted under the `--vx-...` custom-property contract. The selector includes `:root` and the active `data-vx-design-system` name. Design-system modes emit `data-vx-mode` selectors; `light` and `dark` additionally receive matching `prefers-color-scheme` rules.

Custom-property collisions after token-name normalization are rejected.

## Breakpoints

`when viewport(...)` and `when container(...)` resolve configured design-system breakpoints before built-in aliases.

## Assets

Resource-capable Visual properties can reference integrity-verified design-system assets through the `asset.<name>` contract. Arbitrary `url(...)` input in governed Visual properties is not treated as a design-system asset.

For the provider, lock, cache, trust, and acquisition layers, use the separate `/project/design-systems` manual.
