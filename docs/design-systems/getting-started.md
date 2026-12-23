# Getting started

The simplest production-oriented path is a local provider file.

## 1. Add a DTCG token document

```json
{
  "color": {
    "$type": "color",
    "brand": {
      "$value": "#3366ff",
      "$description": "Primary brand color"
    },
    "action": {
      "$value": "{color.brand}"
    }
  }
}
```

Save it as `design/tokens.json`.

## 2. Configure the provider

```ts
import { defineConfig } from '@vx-foundation/core'

export default defineConfig({
  designSystemProvider: {
    format: 'dtcg',
    path: 'design/tokens.json',
    name: '@acme/design',
    version: '1.0.0'
  }
})
```

`path` and `remote` are mutually exclusive. A provider must configure exactly one.

## 3. Run the application

```bash
vx dev
```

Core loads the source, normalizes it through the provider, validates the resulting IR, resolves the active visual design system, and passes it to the compiler/dev server.

For a local file provider, development watch defaults to enabled unless `watch: false` is configured.

## 4. Validate native VX IR when authoring IR directly

```bash
vx design:validate design/system.json
vx design:inspect design/system.json
```

These commands consume declarative VX Design System IR documents. They are not generic Tokens Studio/DTCG converter commands.

## 5. Lock a governed provider

```bash
vx design:lock
vx design:verify
vx design:audit
```

`design:lock` deliberately bypasses persistent design-system import/plugin cache while minting trust. The lock is created from freshly acquired/imported semantics.

## Minimal security policy

```ts
export default defineConfig({
  designSystemProvider: {
    format: 'dtcg',
    path: 'design/tokens.json',
    name: '@acme/design',
    version: '1.0.0'
  },

  designSystemSecurity: {
    allowedSourceKinds: ['file'],
    allowedFormats: ['dtcg']
  }
})
```

## Development update behavior

Local providers can be watched. Provider sessions compute semantic differences between accepted revisions, but the current core dev integration performs a complete module-graph invalidation and browser full reload after a successful update.
