# VX Design System Providers

Canonical 1.0 manual: `docs/design-systems/README.md` and `/project/design-systems` in `apps/docs`.
VX Phase 3 turns external design-system formats into the same validated Design System IR v1 used by the compiler. A provider is a translation boundary, not a new styling engine and not an execution escape hatch.

Official documentation: https://vx.veellv.tech/design-systems/providers

## Built-in declarative providers

`@vx-foundation/design-system-providers` includes deterministic importers for:

- VX Design System IR JSON;
- DTCG design-token JSON;
- Tokens Studio legacy JSON;
- Tokens Studio DTCG JSON;
- Figma Variables REST response documents.

Every importer returns `DesignSystemProviderResult`: validated IR, validated component mappings, a content-derived revision, warnings, and provider metadata. The revision is SHA-256 over canonical IR + mappings, so development hot reload detects content changes even when package/version metadata does not change.

## Configuration

A project may select one declarative file provider:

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

Other formats use `format: 'dtcg'`, `format: 'figma-variables'`, or `format: 'vx-ir'`. Figma payloads containing multiple variable collections require an explicit `collection` selection.

## Source conflict policy

VX resolves exactly one active design-system source. These are mutually exclusive:

1. a direct `designSystem` visual configuration;
2. a configured `designSystemProvider` file;
3. a design system published by an authorized plugin.

If more than one source is active, VX fails with `VX_DESIGN_SYSTEM_SOURCE_CONFLICT`. It never chooses by incidental order.

## Component mappings

Providers can attach declarative mappings from external component identifiers into component contracts already declared in Design System IR:

```json
{
  "source": "Figma/Button/Primary",
  "component": "PrimaryButton",
  "props": { "variant": "tone" },
  "events": { "click": "press" },
  "slots": { "text": "label" }
}
```

The target component must exist; target props/events/slots must exist in its contract; duplicate target mappings are rejected. Mappings are metadata only and cannot select executable modules.

## Hot reload

`vx dev` watches the configured provider file by default. The watcher:

- requires a project-relative regular file;
- rejects symlinks and root escapes;
- bounds the input to 4 MiB;
- debounces filesystem events;
- imports and validates a fresh immutable result;
- publishes only a new content revision;
- triggers a full application reload after successful validation.

Production builds do not watch files. They consume one deterministic snapshot.

## Plugin publication

Plugin Manifest v1 has the `design-system-provider` capability. A sandboxed plugin may call `publishDesignSystem(system, mappings)` only when its exact Phase 0 grant includes that capability.

The host re-runs Design System IR and mapping validation before accepting the publication. The sandbox publishes serialized data; it cannot register a provider JavaScript module to be executed in the VX host process.

This keeps the boundary:

```text
external acquisition
        ↓
permissioned plugin / declarative file
        ↓
serialized provider payload
        ↓
Design System IR validation
        ↓
compiler VisualDesignSystem projection
```

## Figma and Tokens Studio acquisition

Importers consume documents/payloads; they do not read tokens from environment variables and do not perform unrestricted remote fetches. Authentication and remote acquisition are intentionally separate so network and secret access can be permissioned/audited independently in a later provider-acquisition layer.


## Plugin cache trust-mint barrier

Plugin-published design systems use the same trust-mint rule as file/remote providers: persistent cache is an optimization, never an authority. VX owns a runtime plugin-cache mode and propagates it through the Plugin Kernel and process sandbox.

- `normal`: deterministic plugins may read/write persistent cache for ordinary dev/build operation.
- `bypass`: persistent plugin cache is neither read nor written. `vx design:lock` always uses this mode.
- `verify`: the cache never supplies the plugin result. The plugin recomputes the value fresh; VX canonicalizes and compares it with any existing cache entry and fails with `VX_PLUGIN_CACHE_MISMATCH` on divergence or invalid cache. Verification does not populate missing cache entries.

This applies equally to trusted integrations using `PluginHost.cache()` and sandboxed plugins using mediated `cache-get` / `cache-set` IPC. A project cannot opt `design:lock` back into `normal` mode.
