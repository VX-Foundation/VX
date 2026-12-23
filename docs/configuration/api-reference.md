# Project configuration API reference

This chapter summarizes the public configuration interfaces. Subsystem manuals provide the deeper semantics.

## `VXConfig`

| Field | Type/shape | Current role |
|---|---|---|
| `root` | `string` | Resolved by Core from the command/API root; not an effective authored override. |
| `srcDir` | `string` | Source directory; default `src`. |
| `outDir` | `string` | Build output directory; default `dist`. |
| `site` | `string?` | Canonical production origin mapped to SEO `siteUrl` when absent there. |
| `styles` | `StyleConfig \| string[]?` | Static/global CSS configuration; array is Core shorthand. |
| `favicon` | `false \| string \| FaviconConfig?` | Convention/explicit favicon policy. |
| `designSystem` | `VisualDesignSystem?` | Inline active Design System candidate. |
| `designSystemProvider` | `DesignSystemProviderConfig?` | Built-in local/remote provider configuration. |
| `designSystemSecurity` | `DesignSystemSecurityConfig?` | Design source trust/supply-chain policy. |
| `organizationPolicy` | `OrganizationPolicyReferenceConfig?` | Signed enterprise policy reference. |
| `server` | `ServerConfig?` | Development server configuration. |
| `adapter` | `AdapterName \| AdapterConfig` | Deployment adapter; resolved default `node`. |
| `integrations` | `IntegrationRef[]` | Plugin/integration activation list; default `[]`. |
| `build` | `BuildConfig?` | Bundler behavior. |
| `plugins` | `PluginPolicyConfig?` | Plugin policy/grants. |
| `seo` | `SEOConfig \| false?` | App metadata/search defaults; normalized by Core. |
| `experimental` | `Record<string, boolean>?` | Feature flags consumed only by implementations that know their keys. |

## `ServerConfig`

`port`, `strictPort`, `host`, `https`.

## `BuildConfig`

`mode`, `targets`, `sourceMaps`, `incremental`, `deterministic`, `reproducible`, `bundleAnalysis`, `chunkPolicy`, `dependencyOptimization`, `assets`, `library`.

## `ChunkPolicyConfig`

`maxInitialBytes`, `maxAsyncBytes`, `maxChunkBytes`, `maxChunkCount`, `minimumSharedBytes`, `enforce`.

## `DependencyOptimizationConfig`

`enabled`, `include`, `exclude`, `force`.

## `AssetBuildConfig`

`publicDir`, `publicAssetMode`, `inlineLimitBytes`, `integrity`, `preload`, `prefetch`, `optimize`, `responsiveImages`.

## `ResponsiveImageBuildConfig`

`source`, `widths`, `formats`, `quality`.

## `LibraryBuildConfig`

`entry`, `name`, `formats`, `fileName`, `external`.

## `StyleConfig`

`mode`, `files`. Current `StyleMode` is only `static`.

## `FaviconConfig`

`source`, `fallback`, `appleTouchIcon`.

## `AdapterConfig`

`name`, `options`.

## Plugin, Design System, SEO, and governance fields

Their nested field sets are fully documented in the dedicated Plugin/Design Systems/SEO/governance manuals. The configuration fidelity gate still checks that their top-level public configuration fields remain represented in this manual.

## `IntegrationRef`

- `name`
- `options`

## `PluginApprovalConfig`

- `version`
- `integrity`
- `execution`

## `PluginGrantConfig`

- `capabilities`
- `permissions`
- `execution`
- `projectRead`
- `outputWrite`
- `integrity`
- `signer`
- `source`

## `PluginPolicyConfig`

- `grants`
- `allowedCapabilities`
- `allowedPermissions`
- `publicKeys`
- `requireSignatures`
- `allowedSigners`
- `allowedPlugins`
- `deniedPlugins`
- `allowTrustedPlugins`
- `requireIntegrityPins`
- `approvalMode`
- `approvals`
- `allowLocalPlugins`
- `allowWorkspacePlugins`
- `defaultTimeoutMs`
- `maxDiagnostics`
- `maxEmittedBytes`
- `maxOperationsPerCall`
- `maxIpcBytes`

The Plugin Host additionally has an internal cache-directory option, but that field is not part of public `PluginPolicyConfig` and is therefore not a `vx.config.ts` project field.

## `DesignSystemProviderConfig`

The common provider fields are:

- `format`
- `name`
- `version`
- `tokensStudioFormat`
- `collection`
- `includeCollectionPrefix`
- `mappings`
- `contrast` — optional resolved color-token contrast policy (`level` or `minimumRatio`).

A provider then selects exactly one source shape:

- local file: `path`, optional `watch`, and no `remote`;
- remote: `remote`, with no `path`/`watch`.

Current `format` values are `vx-ir`, `dtcg`, `tokens-studio`, and `figma-variables`.

## `DesignSystemRemoteSecurityConfig`

- `enabled`
- `allowedHosts`
- `deniedHosts`
- `allowPrivateNetwork`
- `maxBytes`
- `timeoutMs`
- `cache`
- `offline`

## `DesignSystemSecurityConfig`

- `lockfile`
- `requireLockfile`
- `frozenLockfile`
- `requireSignatures`
- `managedSigningRequired`
- `requireAssetIntegrity`
- `publicKeys`
- `allowedSigners`
- `allowedSourceKinds`
- `deniedSourceKinds`
- `allowedFormats`
- `deniedFormats`
- `allowedDesignSystems`
- `deniedDesignSystems`
- `approvalMode`
- `approvals`
- `cacheImports`
- `remote`

## `OrganizationPolicyReferenceConfig`

- `policyFile`
- `trustStoreFile`
- `required`

## Adapter and build enums

`BuildMode` is `development | production`.

`BuildTarget` is `browser | server | edge | static | library`.

`SourceMapPolicy` is `false | hidden | linked | inline`.

`StyleMode` is currently only `static`.

`PluginExecutionMode` is `sandboxed | trusted`.

`PluginSourceKind` is `package | workspace | local`.

The complete `SEOConfig`/`SEOMetadata` field reference lives in the SEO manual because those types are defined in `packages/types/src/seo.ts`, not `config.ts`.

## `DesignSystemRemoteCredentialConfig`

Bearer credential form:

- `type: 'bearer'`
- `env`

Header credential form:

- `type: 'header'`
- `env`
- `header`

## `DesignSystemRemoteSourceConfig`

HTTPS source form:

- `kind: 'https'`
- `url`
- `credential`

Figma source form:

- `kind: 'figma'`
- `fileKey`
- `credentialEnv`
- `authentication` (`figma-token` or `bearer`)
- `host` (`api.figma.com` or `api.figma-gov.com`)

## `FaviconOption`

- `false` — disable discovery;
- `string` — explicit public-relative primary icon;
- `FaviconConfig` — primary/fallback/apple-touch policy.

## Asset enum values

`publicAssetMode` accepts `preserve | hashed | both`.

`integrity` accepts `sha256 | sha384 | sha512 | false`.

Responsive image `formats` accept `avif | webp | png | jpeg`.

Library `formats` accept `es | cjs`.
