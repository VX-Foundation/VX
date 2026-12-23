# Plugin API for Design System providers

Custom executable design-system integration uses the general VX Plugin API.

## Manifest

```ts
const manifest = {
  manifestVersion: 1,
  name: '@acme/vx-design-plugin',
  version: '1.0.0',
  apiVersion: '1',
  framework: '>=0.2.0 <2.0.0',
  capabilities: ['design-system-provider'],
  permissions: ['read-project'],
  deterministic: true
}
```

`design-system-provider` is a known capability.

## Publication

```ts
context.publishDesignSystem(system, mappings)
```

The host requires the capability, parses/validates IR, validates mappings, restricts plugin/system identity conflicts, records provenance, and computes the semantic revision.

## Project file reads

A plugin that needs a local token file declares `read-project`, and the project grant must provide explicit `projectRead` scope.

```ts
const source = await context.readProjectFile('design/tokens.json')
```

The host rejects out-of-scope paths, project escape, symlinks, non-files, and oversized reads.

## Plugin cache

```ts
await context.cache(key, factory)
```

uses the Plugin Host cache. Cache identity incorporates plugin identity/version/cache version/integrity plus the supplied key.

## Provenance

Publication captures plugin identity/version, execution mode, deterministic declaration, source identity/kind/integrity when available, package version, detached-manifest state, signer, and manifest integrity.

Core materialization recalculates the semantic revision and rejects a forged/mismatched publication revision.
