# Package Tiers

VX ships many packages. They do not all carry the same promise. Every workspace package belongs to exactly one tier, recorded in `release/package-tiers.json` and enforced by `node scripts/verify-package-tiers.mjs`.

## Core

Core packages are the path every application takes: create a project, develop, build, and deploy. Compatibility rules in `COMPATIBILITY.md`, the stabilization process in `STABILIZATION.md`, and the support policy apply to this tier first. A defect here blocks a release.

| Area | Packages |
| --- | --- |
| Language and compiler | `language`, `compiler`, `interop`, `types` |
| Runtime and UI | `runtime`, `widgets`, `forms`, `icons`, `design-system` |
| Routing and server | `router`, `server` |
| Build and tooling | `bundler`, `tooling`, `core`, `cli`, `create-vx`, `plugins`, `package-system` |

## Experimental

Experimental packages are published for evaluation. Their APIs may change or be removed in any release, they are not required to build an application, and a defect in them does not block a core release.

| Area | Packages |
| --- | --- |
| Data and offline | `data`, `cache`, `pwa` |
| External islands | `react`, `vue`, `svelte` |
| Design system supply chain | `design-system-acquisition`, `design-system-providers`, `design-system-security` |
| Organization and distribution | `governance`, `release` |
| Developer tools | `devtools`, `language-server`, `vx-vscode`, `testing`, `benchmark`, `security-testing` |

## Rules

1. A new package starts as experimental.
2. A core package must not depend on an experimental package. `knownCoreToExperimental` is empty and the check fails when a dependency is added.
3. Promotion to core requires real application use, behavioural tests that exercise the package in a browser or server process, and an entry in `CHANGELOG.md`.
4. Moving a package from core to experimental is a breaking change for the release line.

## Using an experimental package

A new application installs only core packages. `core` and `cli` load the experimental packages they can work with on demand:

- configuring `designSystemProvider` or `designSystemSecurity` needs `@vx-foundation/design-system-providers`, `@vx-foundation/design-system-security`, and, for remote sources, `@vx-foundation/design-system-acquisition`;
- an organization policy, set through `organizationPolicy` or any `VX_ORGANIZATION_*` variable, and the `vx governance:*` commands need `@vx-foundation/governance`;
- `vx release:*` and `vx publish` need `@vx-foundation/release`.

When the package is missing, the feature stops with `VX_OPTIONAL_PACKAGE_REQUIRED` and names the package to install. A requested organization policy never falls back to running without it.
