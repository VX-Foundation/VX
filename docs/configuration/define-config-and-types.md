# `defineConfig`, `VXConfig`, and typing

The canonical helper is:

```ts
import { defineConfig } from '@vx-foundation/core';
```

Its current implementation is intentionally simple:

```ts
function defineConfig(config: Partial<VXConfig>): Partial<VXConfig>
```

It returns the same object. Its value is TypeScript contextual typing, completion, and a single public configuration shape shared with tooling.

## Public type source

`VXConfig` and its nested configuration interfaces are exported by `@vx-foundation/types`. Important nested contracts include:

- `AdapterConfig`
- `ServerConfig`
- `StyleConfig`
- `FaviconConfig`
- `BuildConfig`
- `ChunkPolicyConfig`
- `DependencyOptimizationConfig`
- `AssetBuildConfig`
- `ResponsiveImageBuildConfig`
- `LibraryBuildConfig`
- `PluginPolicyConfig`
- `DesignSystemSecurityConfig`
- `OrganizationPolicyReferenceConfig`
- `SEOConfig`

## Resolved versus authored configuration

The authored object is partial. The resolved object returned by `loadConfig()` fills framework defaults such as `root`, `srcDir`, `outDir`, `server`, `adapter`, `integrations`, `styles`, SEO normalization, and `experimental`.

Build configuration has a second normalization phase. `normalizeBuildOptions()` turns optional build values into a `NormalizedBuildOptions` object with concrete defaults for targets, source maps, chunk budgets, dependency optimization, assets, and styles.

## Validation boundary

Do not treat TypeScript as the only validation. JavaScript configuration files are supported, and configuration is considered untrusted input at build time. The bundler runs runtime checks before filesystem mutation, including path containment, enum validation, numeric bounds, and regular-file checks for configured static styles.
