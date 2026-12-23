# Package and Plugin Contracts

VX 1.0 no longer treats installation or a self-declared plugin manifest as authorization.

Move undeclared subpath imports to published exports. Add public contract metadata, integrity, provenance, deprecation, and migration records.

## Plugin Manifest v1

Every executable plugin must declare `manifestVersion: 1`, Plugin API `1`, a VX `framework` compatibility range, capabilities, permissions, deterministic behavior, and a stable identity. Package/subpath identity must match the module requested by the project.


## Kernel resolution

VX 1.0 separates plugin discovery from plugin activation. Discovery reads metadata only. The Kernel resolves only explicitly configured integrations, validates framework compatibility, resolves `requires` edges, rejects missing/incompatible/cyclic dependencies, and then activates plugins in deterministic topological order through the Phase 0 host.

`requires` never means auto-install. Each dependency must be explicitly configured and granted independently.

Workspace-linked packages use a dedicated policy gate: enable `plugins.allowWorkspacePlugins` only when required and pin the workspace package name in the grant's `source` field.

## Exact grants

Every project integration must have an exact security grant:

```ts
export default defineConfig({
  integrations: [
    { name: '@acme/vx-plugin' }
  ],
  plugins: {
    grants: {
      '@acme/vx-plugin': {
        capabilities: ['build', 'emit-file'],
        permissions: ['read-project', 'write-output'],
        projectRead: ['design/tokens.json'],
        outputWrite: ['assets/**']
      }
    }
  }
});
```

Capabilities or permissions declared by the plugin but absent from the grant reject activation. Grants that authorize capabilities the plugin did not declare also reject activation, preventing permission drift from silently becoming available after an update.

## Local plugins

Project-relative executable plugins are disabled by default. If temporarily required during development, enable `plugins.allowLocalPlugins` and pin the exact local `source` in its grant. Do not use local-plugin enablement as a production distribution mechanism.

## Privileged hooks

`view-transform`, `route-middleware`, and `adapter` are trusted-only in Plugin API v1 because their legacy contracts select executable modules later loaded by the main VX process. Third-party sandboxed plugins must migrate away from these hooks until mediated equivalents exist.

## Signing and integrity

Published plugins can provide a detached `vx.plugin.json` containing SHA-512 source integrity and Ed25519 signature metadata. Projects/organizations may pin both integrity and signer and may require signatures globally.

Filesystem access must use mediated APIs and scoped grants; environment, network, process, CommonJS, native addons and host/compiler internals are not sandbox plugin APIs.
