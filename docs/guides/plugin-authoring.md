# Plugin Authoring

VX treats executable plugins as untrusted by default. Installing a package is not permission to execute it with project privileges.

## Manifest v1

Every executable plugin declares a versioned manifest:

```ts
manifest: {
  manifestVersion: 1,
  name: '@acme/vx-plugin',
  version: '1.0.0',
  apiVersion: '1',
  framework: '>=0.3.0 <0.4.0',
  capabilities: ['build', 'emit-file'],
  permissions: ['read-project', 'write-output'],
  deterministic: true
}
```

The manifest is a request, not an authorization. The project must grant the exact same capabilities and permissions in `vx.config`:

```ts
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
```

A missing grant, extra declared capability, extra permission, or mismatched execution mode rejects the plugin before setup.


## Compatibility and plugin dependencies

Executable plugins must declare the VX framework range they support. VX accepts a deliberately restricted, fail-closed semver grammar: `*`, exact `x.y.z`, caret/tilde ranges, or whitespace-separated comparators such as `>=1.0.0 <2.0.0`. Ambiguous partial/wildcard alternatives are rejected rather than broadened silently.

A plugin can require another configured plugin:

```ts
requires: {
  '@acme/vx-tokens': '^1.0.0'
}
```

This is an ordering/compatibility contract only. VX does not install or auto-activate the dependency. Both plugins must be present in `integrations` and independently authorized by project policy. Missing dependencies, incompatible versions and cycles fail before any plugin `setup()` executes.

## Discovery and workspace packages

Discovery never means trust. `vx plugins:list` and `vx plugins:inspect` inspect metadata without activating plugin code. `vx plugins:verify` performs resolution and the full security path.

Workspace-linked executable packages are treated as mutable local code. They are disabled unless `plugins.allowWorkspacePlugins` is enabled, and their grant must pin the exact package source. Registry/package and workspace plugin manifest versions must match the package version.

## Sandbox contract

Sandboxed plugins execute in a separate Node process. The process is ESM-only and uses a restricted module loader plus mediated host APIs. Direct access to filesystem, network, child processes, worker threads, environment/process APIs, native addons, WASI, WebAssembly, and CommonJS is not part of Plugin API v1.

Project files must be read through `context.readProjectFile()` and must match a `projectRead` scope. Generated files must use `context.emitFile()` and match an `outputWrite` scope. Secret-like files, traversal, symlink escapes, and protected project directories remain blocked even when a broader scope was mistakenly granted.

Local project-relative executable plugins are disabled by default. When explicitly enabled, their grant must pin the exact `source` specifier.

## Privileged capabilities

`view-transform`, `route-middleware`, and `adapter` can cause modules to execute in the main build/server process. They are therefore trusted-only in Plugin API v1. Sandboxed third-party plugins cannot use them indirectly to escape the sandbox.

Future mediated variants may relax this rule only when their inputs and effects can be validated without executing plugin-selected modules in the host process.

## Integrity and signatures

Published plugins may ship a detached `vx.plugin.json`. VX can pin a source SHA-512 integrity value, require an Ed25519 signer, and enforce trusted public keys. Signature metadata belongs in the detached manifest, not executable plugin code.

Use `vx integrations verify` to inspect the resolved execution mode, capabilities, permissions, signer, and source-integrity state before build/deployment.

## Resource limits

The host bounds plugin setup/hooks, operation count, IPC payload size, diagnostics, emitted bytes, individual files, source package size, and deterministic cache values. A timeout terminates the sandbox process rather than leaving plugin code running in the host.

Plugin code must not depend on undocumented compiler/runtime internals. Only public Plugin API contracts are compatibility-stable.
