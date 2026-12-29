# @vx-foundation/plugins

> **Stability: internal.** Comes with `@vx-foundation/core` and is not meant to be imported by a project. It can change in any release. See the [stability policy](https://github.com/VX-Foundation/vx/blob/main/docs/STABILITY.md).

Zero-trust, capability-based plugin host and official deterministic VX plugins.

> VX 1.0 plugin work starts from security boundaries, not arbitrary extension hooks. A plugin manifest requests access; only an exact project grant authorizes it.

## Security model

Sandboxed executable plugins run in a separate Node process with ESM-only module loading, mediated project I/O, explicit capabilities/permissions, bounded IPC and operation budgets, timeouts, source identity, and optional detached Ed25519 signatures.

By default:

- no plugin grant means no activation;
- local project-relative plugins are disabled;
- direct filesystem, network, process, child-process, worker, native-addon, WASI, WebAssembly, and CommonJS access is blocked;
- `read-project` and `write-output` require explicit path scopes;
- `view-transform`, `route-middleware`, and `adapter` remain trusted-only because they select executable modules for the host process.

Example project policy:

```ts
plugins: {
  grants: {
    '@vx-foundation/plugins/sitemap': {
      capabilities: ['build', 'emit-file'],
      permissions: ['read-project', 'write-output'],
      projectRead: ['dist/vx.routes.json'],
      outputWrite: ['sitemap.xml']
    }
  }
}
```

Import only documented public entrypoints. Internal compiler/runtime paths are not part of the plugin compatibility contract.

## Compatibility

- Node.js 22 LTS or 24 LTS
- ESM-only sandboxed plugins
- Plugin manifest version 1 / Plugin API version 1
- explicit VX framework compatibility range on every executable plugin
- dependency ordering through explicit `requires` entries only; no transitive auto-activation
- Public API compatibility enforced from the frozen VX API baseline


## Kernel and discovery

The Plugin Kernel separates discovery from execution. `discoverPluginCandidates()` reads project/package metadata and detached manifests only; it never imports plugin code. A discovered candidate still needs Kernel resolution, framework/dependency compatibility, sandbox isolation, and an exact Phase 0 security grant before setup can run.

A plugin may declare another plugin dependency using `requires`, but VX will not install or activate that dependency implicitly. The dependency must also appear in the application's `integrations` list and have its own security grant.

Workspace-linked package plugins are classified separately from registry packages. Because they are mutable local code, they require `plugins.allowWorkspacePlugins: true` plus an exact `source` pin.

CLI inspection is intentionally split:

- `vx plugins:list` — metadata-only discovery;
- `vx plugins:inspect <name>` — metadata-only inspection;
- `vx plugins:verify` — full resolution, sandbox and authorization verification.

## Security reporting

Report vulnerabilities through the private security advisory channel on the canonical repository. Do not disclose exploit details in public issues.

## License

MIT © 2026 Veelv
