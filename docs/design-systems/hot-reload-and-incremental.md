# Hot reload, semantic diffs, and incremental behavior

VX contains incremental primitives, but the current app dev path is documented at its real level.

## Provider sessions

`DesignSystemProviderSession` keeps the current accepted result and serializes observer application.

Same revision means no update. A changed revision triggers `diffDesignSystems()`.

The session advances `current` only after the consumer successfully accepts the update.

## Change kinds

```text
token-added
token-removed
token-kind-changed
token-value-changed
theme-added
theme-removed
variant-added
variant-removed
component-added
component-removed
component-contract-changed
asset-added
asset-removed
asset-source-changed
```

Each change carries a semantic path and breaking flag.

## Watch safety

The local watcher debounces events, protects against symlink/path replacement, bounds bytes, prevents stale async generations from publishing, and uses a serialized session.

## Current Core behavior

After accepting a new design system, Core currently performs:

```ts
server.moduleGraph.invalidateAll()
server.ws.send({ type: 'full-reload', path: '*' })
```

So VX currently provides semantic incremental change detection, not dependency-proven selective design-system recompilation.
