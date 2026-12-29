# CLI framework contract

This manual treats these files as primary implementation sources:

```text
packages/core/src/cli/cli.ts
packages/core/bin/vx.js
packages/core/src/cli/scaffold/*
packages/core/src/cli/commands/*
packages/core/test/cli/*

packages/core/*
packages/tooling/*
packages/package-system/*
packages/design-system/*
packages/design-system-security/*
packages/plugins/*
packages/release/*
packages/governance/*
```

## Command registry rule

Every command registered with `cli.command(...)` must appear in `docs/cli/command-reference.md`. Every option registered on a command must also be represented there. The documentation verifier enforces command/reference parity against `packages/core/src/cli/cli.ts`.

## Behavior rule

Topic chapters must not promote an implementation detail to a stronger contract than the handler actually provides. Current examples deliberately recorded as limits include:

- `vx new --overwrite` performs an explicit transactional replacement with rollback; existing targets remain protected by default;
- `server.host` is not currently forwarded by `vx dev`;
- `doctor`'s Node check is looser than the package engine range;
- dependency-kind options attached to `remove`/`update` are not consumed by those handlers;
- `lint --fix` does not currently fail at the final issue-count gate;
- `--no-install` does not disable `vx.lock` synchronization;
- `vx test` dispatches project scripts rather than embedding a hidden test runner.

## Documentation release rule

A change to command name, alias, positional argument, option, default, handler semantics, package-manager detection, security behavior, or current limitation requires the CLI manual and its fidelity verifier to change in the same release.
