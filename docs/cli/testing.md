# `vx test` and `vx test:component`

## `vx test [root]`

`vx test` orchestrates scripts from the project's own `package.json`. It does not embed a separate test framework runner.

With no `--kind` and no `--all`, VX requires the project to define a `test` script.

Supported kind mapping:

```text
unit           → test
component      → test:component
dom            → test:dom
ssr            → test:ssr
hydration      → test:hydration
route          → test:route
action         → test:action
endpoint       → test:endpoint
browser        → test:e2e
visual         → test:visual
accessibility  → test:accessibility
performance    → test:performance
security       → test:security
fuzz           → test:fuzz
```

Options:

```text
--filter <pattern>
--kind <comma-separated kinds>
--watch
--coverage
--update-snapshots
--all
```

When a requested non-base test layer is not configured, VX prints a skip warning and continues. If the base `test` script is required but absent, the command fails.

The selected package manager runs each script and VX forwards supported flags to it/script invocation.

## `vx test:component <file>`

This command is different: it uses `createComponentHarness()` directly, asserts that the component compiles through the production harness, and reports the number of generated Visual source-map entries.
