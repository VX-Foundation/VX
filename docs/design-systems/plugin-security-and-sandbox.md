# Plugin security, permissions, and sandbox

Design-system plugins inherit the VX plugin security model.

## Exact grants

Manifest capabilities and permissions must match the project grant. Grants can constrain capabilities, permissions, execution mode, read/write scopes, integrity, signer, and source.

Organization-level ceilings can restrict them further.

## Minimal provider

A plugin that only publishes constant IR needs:

```text
capability: design-system-provider
permissions: none
```

A plugin that reads a project token file adds `read-project` plus explicit `projectRead`.

## Sandboxed execution

Sandboxed plugins cannot use privileged capabilities such as `view-transform`, `route-middleware`, or `adapter`.

A design-system provider does not need those capabilities to publish IR.

## No escalation

Calling `publishDesignSystem()` without `design-system-provider` fails.

Calling `readProjectFile()` without `read-project` fails.

Read/write path scope is enforced by the host.

## Two-layer trust

Plugin source/manifest integrity/signature policy is distinct from the design-system lock. A governed project can bind both the executable plugin source and the design-system semantics it publishes.

## Adversarial hardening (P1-G.1)

Sandboxed plugins cannot import VX sandbox-internal modules. Internal bootstrap files are a separate trust domain, not part of the plugin module allowlist. Plugin and dependency modules are content-pinned after source approval; a module changed between snapshot and load fails with `VX_PLUGIN_SOURCE_CHANGED_AFTER_SNAPSHOT`.

All mediated IPC must belong to an active host call and is budgeted per call. Persistent deterministic cache is fail-closed: corrupted cache is rejected, reads avoid following symlinks where the platform supports `O_NOFOLLOW`, and new entries are written through exclusive temporary files plus atomic rename. Existing deterministic entries cannot be silently replaced by different content.
