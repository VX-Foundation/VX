# VX CLI

The `vx` command is the operational interface to the VX framework. It creates projects, starts development, builds and previews applications, runs compiler-backed checks, manages VX dependencies, stages and publishes libraries, verifies plugins and Design Systems, and exposes the enterprise governance operations implemented by the workspace.

This manual documents the CLI that exists in `packages/core/src/cli/cli.ts` today. Command names, aliases, options, defaults, package-manager behavior, security boundaries, and known implementation limits are treated as executable framework contracts rather than aspirational examples.

## Mental model

```text
terminal / CI
     │
     ▼
packages/core/bin/vx.js
     │
     ▼
packages/core/dist/cli/cli.js
     │
     ├─ Core: dev / build / preview / config
     ├─ Tooling: check / format / inspect / migrate
     ├─ Package System: add / remove / update / vx.lock
     ├─ Design System: validate / inspect / diff / lock / verify / audit
     ├─ Plugins: discover / inspect / verify
     ├─ Package + Release: package / publish / release:*
     └─ Governance: signed policy, transparency, recovery, evidence, release attestation
```

## Recommended reading order

1. [Getting started](getting-started.md)
2. [Installation and invocation](installation-and-invocation.md)
3. [Command model and global behavior](command-model-and-global-options.md)
4. [Package-manager neutrality](package-manager-neutrality.md)
5. [Project creation](project-creation.md)
6. [Development server](development-server.md)
7. [Build](build.md)
8. [Project checks](project-checks.md)
9. [Testing](testing.md)
10. [Dependency management](dependency-management.md)
11. [Design System commands](design-system-commands.md)
12. [Plugin commands](plugin-commands.md)
13. [Packaging and publishing](package-and-library-staging.md)
14. [Release management](release-management.md)
15. [Enterprise governance CLI](governance-overview.md)
16. [Complete command reference](command-reference.md)
17. [Framework contract](framework-contract.md)
18. [Production checklist](production-checklist.md)

## Important boundaries

- The CLI is package-manager neutral for generated projects and project-level package/test/publish operations: npm, pnpm, Yarn, and Bun are recognized.
- `vx test` dispatches to scripts declared by the project; it is not a second hidden test runner.
- `vx check`, `vx format`, `vx lint`, `vx inspect`, and `vx migrate` operate on `.vx` source through `@vx-foundation/tooling`.
- `vx publish` is a dry run unless `--execute` is explicitly passed.
- Enterprise `governance:*` commands are cryptographic/governance operations; they are not ordinary application-development commands.
- A few registered options have current implementation limits. Those are documented explicitly instead of being presented as fully working behavior.
