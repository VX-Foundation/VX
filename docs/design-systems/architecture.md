# Architecture

The Design Systems subsystem is split into explicit trust and responsibility boundaries.

## 1. Configuration boundary

`VXConfig` accepts three design-system source families:

```ts
designSystem?: VisualDesignSystem
designSystemProvider?: DesignSystemProviderConfig
integrations: IntegrationRef[]
```

A plugin in `integrations` can publish a design system only when its manifest and project grant include the `design-system-provider` capability.

The core resolves the active source with `resolveActiveDesignSystem()`. More than one source is a hard error.

## 2. Acquisition boundary

`designSystemProvider` requires exactly one of:

```ts
path: string
```

or:

```ts
remote: DesignSystemRemoteSourceConfig
```

Local source paths are project-relative and security-checked. Remote sources are acquired by `@vx-foundation/design-system-acquisition` under an explicit `designSystemSecurity.remote` policy.

Providers do not own secrets or arbitrary network access. Figma authentication, for example, is handled by acquisition and the resulting JSON payload is then passed to the Figma provider.

## 3. Provider boundary

Official providers convert external payloads into one canonical result:

```ts
interface DesignSystemProviderResult {
  metadata: DesignSystemProviderMetadata
  system: DesignSystemIR
  mappings: readonly DesignComponentMappingIR[]
  revision: string
  warnings: readonly string[]
}
```

Every official provider is deterministic and reports `pipelineVersion: 1`.

The semantic `revision` is `sha256(canonical({ system, mappings }))`, represented as a `sha256-...` string.

## 4. IR boundary

`DesignSystemIR` is the stable, declarative contract used by the host:

```text
tokens
aliases
themes
variants
breakpoints
roles
components
assets
```

Provider-specific structures do not escape this boundary.

## 5. Validation and resolution

`@vx-foundation/design-system` owns strict parsing, validation, reference resolution, theme/variant selection, component mapping validation, semantic diffs, and projection into the visual compiler.

External sources do not gain compiler internals.

## 6. Governance boundary

`@vx-foundation/design-system-security` verifies source integrity, lock identity, semantic revision, signer policy, Ed25519 attestations, source/format allow/deny policy, organization approvals, and declared asset bytes/integrity.

Remote acquisition has a second boundary for DNS, TLS, allowed hosts, private networks, response limits, credentials, and cache.

## 7. Plugin boundary

Custom executable providers use the general Plugin API. A plugin publishes serialized `DesignSystemIR` and mappings through:

```ts
context.publishDesignSystem(system, mappings)
```

The host reparses and validates the publication, computes a semantic revision, captures immutable plugin provenance, and revalidates that revision when materializing the publication.

The plugin does not inject a new CSS compiler or gain arbitrary access to filesystem, process, network, environment variables, or compiler internals through the design-system capability.

## 8. Visual projection

`toVisualDesignSystem()` projects resolved IR into the compiler-facing `VisualDesignSystem`, including tokens, token kinds, modes, breakpoints, and roles.

The existing Visual compiler consumes that object. There is one styling pipeline, not a provider-specific runtime.

## Responsibility table

| Layer | Owns |
| --- | --- |
| Core config | source selection and integration |
| Acquisition | controlled source bytes |
| Providers | source-format normalization |
| Design System | IR validation/resolution/diff/projection |
| Security | lock, integrity, assets, attestations, policy |
| Plugins | governed executable extension boundary |
| Visual compiler | property/role resolution and CSS generation |
