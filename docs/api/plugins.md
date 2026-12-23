# @vx-foundation/plugins

Versioned, capability-based plugin host and official deterministic VX plugins.

Current package line: `0.3.0`.

## Public entries

- `.` -> `./dist/index.d.ts`
- `./host` -> `./dist/host.d.ts`
- `./kernel` -> `./dist/kernel.d.ts`
- `./registry` -> `./dist/registry.d.ts`
- `./sandbox` -> `./dist/sandbox.d.ts`
- `./signing` -> `./dist/signing.d.ts`
- `./sitemap` -> `./dist/sitemap/index.d.ts`
- `./source-integrity` -> `./dist/source-integrity.d.ts`
- `./version-range` -> `./dist/version-range.d.ts`

## Exported symbols

- `canonicalPluginManifest` - function in `host.ts`
- `discoverPluginCandidates` - function in `registry.ts`
- `initialize` - const in `sandbox-loader.ts`
- `isolatedIntegrationMetadata` - function in `isolation.ts`
- `IsolatedIntegrationMetadata` - interface in `isolation.ts`
- `IsolatedPluginOptions` - interface in `sandbox.ts`
- `KNOWN_PLUGIN_CAPABILITIES` - const in `policy.ts`
- `KNOWN_PLUGIN_PERMISSIONS` - const in `policy.ts`
- `load` - const in `sandbox-loader.ts`
- `markIsolatedIntegration` - function in `isolation.ts`
- `officialPluginCatalog` - function in `registry.ts`
- `PluginCacheMode` - type in `cache-mode.ts`
- `PluginCandidate` - interface in `registry.ts`
- `PluginCandidateAvailability` - type in `registry.ts`
- `PluginCandidateOrigin` - type in `registry.ts`
- `PluginDiscoveryOptions` - interface in `registry.ts`
- `PluginExecutionContext` - interface in `host.ts`
- `PluginHost` - class in `host.ts`
- `pluginHostFrameworkVersion` - function in `version.ts`
- `PluginHostPolicy` - interface in `host.ts`
- `PluginHostRuntimeOptions` - interface in `host.ts`
- `PluginKernel` - class in `kernel.ts`
- `PluginKernelOptions` - interface in `kernel.ts`
- `PluginKernelRecord` - interface in `kernel.ts`
- `PluginKernelSnapshot` - interface in `kernel.ts`
- `PluginKernelState` - type in `kernel.ts`
- `PluginSecurityRecord` - interface in `host.ts`
- `PluginSourceIdentity` - interface in `policy.ts`
- `PluginSourceSnapshot` - interface in `source-integrity.ts`
- `PRIVILEGED_PLUGIN_CAPABILITIES` - const in `policy.ts`
- `resolve` - const in `sandbox-loader.ts`
- `ResolvedPluginGrant` - interface in `policy.ts`
- `resolvePluginCacheMode` - function in `cache-mode.ts`
- `resolvePluginGrant` - function in `policy.ts`
- `satisfiesPluginVersion` - function in `version-range.ts`
- `scopeAllows` - function in `policy.ts`
- `signPluginManifest` - function in `signing.ts`
- `SitemapOptions` - interface in `sitemap/index.ts`
- `snapshotPluginSource` - function in `source-integrity.ts`
- `validatePluginManifest` - function in `policy.ts`
- `validatePluginVersionRange` - function in `version-range.ts`
- `validateScope` - function in `policy.ts`

## Stability

Only entries listed above are public. Imports from `src`, `dist`, or undeclared files are unsupported and rejected by the official-application gate.
