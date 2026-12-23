# API reference

The public TypeScript declarations are the source of truth.

## `DesignSystemProviderConfigFormat`

```text
vx-ir
dtcg
tokens-studio
figma-variables
style-dictionary
```

## `DesignSystemProviderConfig`

```text
format
name
version
tokensStudioFormat?
collection?
includeCollectionPrefix?
mappings?
contrast?
path + watch?
OR remote
```

## `DesignSystemRemoteSourceConfig`

```text
https: kind, url, credential?
figma: kind, fileKey, credentialEnv, authentication?, host?
```

## `DesignSystemRemoteSecurityConfig`

```text
enabled?
allowedHosts?
deniedHosts?
allowPrivateNetwork?
maxBytes?
timeoutMs?
cache?
offline?
```

## `DesignSystemSecurityConfig`

```text
lockfile?
requireLockfile?
frozenLockfile?
requireSignatures?
managedSigningRequired?
requireAssetIntegrity?
publicKeys?
allowedSigners?
allowedSourceKinds?
deniedSourceKinds?
allowedFormats?
deniedFormats?
allowedDesignSystems?
deniedDesignSystems?
approvalMode?
approvals?
cacheImports?
remote?
```

## `DesignSystemIR`

```text
schema
schemaVersion
name
version
tokens
aliases?
themes?
variants?
breakpoints?
roles?
components?
assets?
```

## Core Design System exports

```text
DESIGN_SYSTEM_LIMITS
DESIGN_SYSTEM_SCHEMA
DESIGN_SYSTEM_SCHEMA_VERSION
DESIGN_TOKEN_KINDS
canonicalizeDesignSystemValue
prettyDesignSystemValue
parseDesignSystemJson
parseStrictDesignJson
validateDesignSystemIR
parseDesignSystemIR
defineDesignSystemIR
resolveDesignSystemIR
resolveDesignTokensIR
toVisualDesignSystem
validateDesignComponentCompatibility
validateDesignComponentMappings
diffDesignSystems
validateDesignSystemContrast
```

## Provider exports

```text
importVxDesignSystemIR
importDtcgDesignTokens
importTokensStudio
importFigmaVariables
importStyleDictionary
DesignSystemProviderSession
watchDesignSystemFile
```

## Core integration exports

```text
validateDesignSystemProviderConfig
loadDesignSystemProvider
loadDesignSystemProviderAsync
loadDesignSystemProviderWithSource
materializePluginDesignSystemPublication
resolveActiveDesignSystem
```

## Plugin publication

```text
IntegrationContext.publishDesignSystem()
PluginDesignSystemProvenance
PluginDesignSystemPublication
```

## Diagnostics

`DesignSystemDiagnostic` contains `code`, `severity`, `path`, `message`, and optional `suggestion`.
