# @vx-foundation/design-system-providers

> **Stability: experimental.** Published for evaluation. Its API can change or be removed in any release. See the [stability policy](https://github.com/VX-Foundation/vx/blob/main/docs/STABILITY.md).

Secure, deterministic translation providers for VX Design System IR.

Providers convert external design-token payloads into the same validated `DesignSystemIR` consumed by the VX compiler. They do not create a parallel styling runtime and they do not receive access to compiler internals.

Official documentation: https://vx.veellv.tech/packages/design-system-providers

## Built-in importers

```ts
import {
  importDtcgDesignTokens,
  importTokensStudio,
  importFigmaVariables,
  importVxDesignSystemIR
} from '@vx-foundation/design-system-providers';
```

Supported inputs:

- canonical VX Design System IR JSON;
- DTCG design-token JSON (supported VX subset);
- Tokens Studio legacy JSON;
- Tokens Studio DTCG JSON;
- Figma Variables REST response payloads.

All string inputs cross the strict JSON boundary with duplicate-key rejection and a 4 MiB input limit. Import results contain immutable validated IR, validated component mappings, warnings, provider metadata, and a content-derived SHA-256 revision.

## Component mappings

Mappings connect an external component identity to a component contract already declared by the design system:

```ts
const result = importVxDesignSystemIR(source, {
  name: '@acme/design',
  version: '1.0.0',
  mappings: [{
    source: 'Figma/Button/Primary',
    component: 'PrimaryButton',
    props: { variant: 'tone' }
  }]
});
```

Mappings are data only. They cannot reference executable modules or create new VX primitives.

## Project provider

VX projects can select one declarative file provider in `vx.config.ts`:

```ts
import { defineConfig } from '@vx-foundation/core';

export default defineConfig({
  designSystemProvider: {
    format: 'tokens-studio',
    path: 'design/tokens.json',
    name: '@acme/design',
    version: '1.0.0',
    tokensStudioFormat: 'auto'
  }
});
```

`vx dev` watches the selected file by default. Production builds consume one deterministic snapshot. Provider files must remain regular, project-relative, non-symlink files.

Hot reload uses generation barriers plus a serialized apply queue: asynchronous imports that finish out of order cannot publish stale revisions, failed applies do not advance the session commit marker, and watched bytes are consumed from verified no-follow file descriptors rather than a second pathname open.

## Plugin providers

Sandboxed plugins may publish serialized design-system data only when their exact Phase 0 grant includes `design-system-provider`. The host validates Design System IR and mappings again before accepting the publication.

Remote acquisition is intentionally separate. This package does not read environment secrets and does not grant unrestricted network access to providers. Figma/Tokens Studio credentials and remote fetching belong to a separately permissioned acquisition layer.
