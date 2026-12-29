# @vx-foundation/design-system

> **Stability: internal.** Comes with `@vx-foundation/core` and is not meant to be imported by a project. It can change in any release. See the [stability policy](https://github.com/VX-Foundation/vx/blob/main/docs/STABILITY.md).

Declarative, versioned Design System IR for VX.

The package treats design systems as data. It does not execute provider code, fetch remote assets, evaluate JavaScript, or grant plugin permissions. The IR covers typed tokens, aliases, themes, variant axes, component contracts, accessibility requirements, design roles, breakpoints, and local/package asset references.

```ts
import { defineDesignSystemIR, parseDesignSystemJson, resolveDesignSystemIR, toVisualDesignSystem } from '@vx-foundation/design-system';

const system = defineDesignSystemIR({
  schema: 'https://vx.veellv.tech/schemas/design-system/v1',
  schemaVersion: 1,
  name: 'acme',
  version: '1.0.0',
  tokens: {
    'color.brand': { kind: 'color', value: '#2563eb' },
    'color.action': { ref: 'color.brand' }
  }
});

const resolved = resolveDesignSystemIR(system);
// For text inputs, parseDesignSystemJson() rejects duplicate JSON keys before IR validation.
const visual = toVisualDesignSystem(system);
```

Component mappings are validated against the official `@vx-foundation/widgets` registry; design systems cannot introduce an alternate primitive namespace.

Documentation: https://vx.veellv.tech/design-systems

## Resource-safe assets

Visual roles must not embed raw `url(...)` values. Declare resources in `assets` with SRI integrity and reference them with `asset.<name>` on supported resource properties such as `backgroundImage`, `mask`, and `cursor`. Asset references are kind-checked, verified against exact project/package bytes, projected to content-addressed `/assets/vx-design/...` paths, and reverified again by dev/build delivery.
