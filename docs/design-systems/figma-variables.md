# Figma Variables

VX supports Figma through the Variables REST API payload shape, not through arbitrary Figma document parsing.

## Expected payload

The provider requires:

```text
meta.variables
meta.variableCollections
```

## Remote configuration

```ts
export default defineConfig({
  designSystemProvider: {
    format: 'figma-variables',
    remote: {
      kind: 'figma',
      fileKey: 'FILE_KEY',
      credentialEnv: 'FIGMA_TOKEN',
      authentication: 'figma-token'
    },
    name: '@acme/design',
    version: '1.0.0',
    collection: 'Theme'
  },

  designSystemSecurity: {
    remote: {
      enabled: true,
      allowedHosts: ['api.figma.com']
    }
  }
})
```

Figma Gov can use `api.figma-gov.com` with a matching allowlist.

## Authentication

Supported acquisition authentication modes are `figma-token` and `bearer`. Credentials come from the configured environment variable; the provider receives the acquired payload, not the secret.

## Collection selection

When multiple variable collections exist, `collection` is required. It may match a unique collection ID or exact collection name.

## Modes become themes

The first mode becomes the base token values. Later modes are projected to IR themes.

## Supported resolved types

```text
COLOR  -> color
FLOAT  -> number
STRING -> string
```

`BOOLEAN` is rejected because IR v1 has no boolean token kind.

## Aliases

A `VARIABLE_ALIAS` can reference a target only inside the selected collection. Cross-collection aliases are rejected.

## Limits

```text
collections: 512
variables before filtering: 32,768
selected tokens: 16,384
modes per collection: 40
```

The provider intentionally leaves authentication/acquisition outside its normalization logic.
