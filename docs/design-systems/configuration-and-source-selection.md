# Configuration and source selection

The public configuration lives in `packages/types/src/config.ts`.

## Provider formats

```ts
type DesignSystemProviderConfigFormat =
  | 'vx-ir'
  | 'dtcg'
  | 'tokens-studio'
  | 'figma-variables'
  | 'style-dictionary'
```

`style-dictionary` imports declarative Style Dictionary token JSON without executing Style Dictionary JavaScript configuration or transforms.

## Shared provider fields

```text
format
name
version
tokensStudioFormat?
collection?
includeCollectionPrefix?
mappings?
```

A source then chooses exactly one local or remote branch.

## Local source

```ts
designSystemProvider: {
  format: 'tokens-studio',
  path: 'design/tokens.json',
  name: '@acme/design',
  version: '2.1.0',
  tokensStudioFormat: 'auto',
  watch: true
}
```

`watch` is legal only for local providers.

## Remote source

```ts
designSystemProvider: {
  format: 'dtcg',
  remote: {
    kind: 'https',
    url: 'https://design.example.com/tokens.json'
  },
  name: '@acme/design',
  version: '2.1.0'
}
```

Remote providers do not poll automatically and cannot configure `watch`.

## Figma source

```ts
designSystemProvider: {
  format: 'figma-variables',
  remote: {
    kind: 'figma',
    fileKey: 'FIGMA_FILE_KEY',
    credentialEnv: 'FIGMA_TOKEN',
    authentication: 'figma-token'
  },
  name: '@acme/design',
  version: '2.1.0',
  collection: 'Theme'
}
```

A remote `kind: 'figma'` requires `format: 'figma-variables'`.

## Tokens Studio format

Valid only for the Tokens Studio provider:

```text
auto
legacy
dtcg
```

`auto` rejects a document that mixes legacy and DTCG token representations.

## Figma collection settings

`collection` accepts an exact collection ID or exact collection name. When multiple collections exist and `collection` is absent, import fails.

`includeCollectionPrefix: true` prefixes normalized token names with the collection name.

## Source conflicts

Exactly one active source is allowed:

```text
designSystem
OR designSystemProvider
OR one plugin publication
```

More than one produces `VX_DESIGN_SYSTEM_SOURCE_CONFLICT`.

## Inline `designSystem`

`designSystem` is a `VisualDesignSystem`, not `DesignSystemIR`.

It is useful for already-resolved inline visual data, but it cannot satisfy lock/signature policy. When policy requires a lock/signature, use a governed provider or plugin publication.
