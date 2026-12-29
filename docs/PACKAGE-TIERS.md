# Package Tiers

VX ships many packages. They do not all carry the same promise. Every workspace package belongs to exactly one tier, recorded in `release/package-tiers.json` and enforced by `node scripts/verify-package-tiers.mjs`. What each tier promises to a project is in [Stability](STABILITY.md).

## Stable

The packages a project imports. They are the public API of VX: the version rule, the compatibility baseline and the support policy apply to them, and a defect here blocks a release.

| Area | Packages |
| --- | --- |
| The framework | `core` (with the `vx` command), `server`, `create-vx` |
| What application code imports | `router`, `runtime`, `widgets`, `forms`, `icons` |

## Internal

The packages the framework is built from. `@vx-foundation/core` brings them; a project does not list or import them, so they can change in any release. A defect here blocks a release like a defect in a stable package, because every application runs through them.

| Area | Packages |
| --- | --- |
| Language and compiler | `language`, `compiler`, `interop`, `types` |
| Build and tooling | `bundler`, `tooling`, `package-system`, `plugins`, `design-system` |

## Experimental

Experimental packages are published for evaluation. Their APIs may change or be removed in any release, they are not required to build an application, and a defect in them does not block a release.

| Area | Packages |
| --- | --- |
| Data and offline | `data`, `cache`, `pwa` |
| External islands | `react`, `vue`, `svelte` |
| Design system supply chain | `design-system-acquisition`, `design-system-providers`, `design-system-security` |
| Organization and distribution | `governance`, `release` |
| Developer tools | `devtools`, `language-server`, `vx-vscode`, `testing`, `benchmark`, `security-testing` |

## Where the tier is shown

`node scripts/verify-package-tiers.mjs --write` copies the tier of each package into the `vx.stability` field of its `package.json`, which is published, and into one line at the top of its README. Without `--write` the script fails when one of them differs from `release/package-tiers.json`. `vx doctor` reads the field from the installed packages and names the ones a project depends on directly that are not stable.

## Rules

1. A new package starts as experimental.
2. A stable or internal package must not depend on an experimental package. `knownFrameworkToExperimental` is empty and the check fails when a dependency is added.
3. Promotion to stable requires real application use, behavioural tests that exercise the package in a browser or server process, and an entry in `CHANGELOG.md`.
4. Moving a package out of stable is a breaking change.
5. A package becomes internal when no project needs to import it; that move is a breaking change for a project that did.

## What a project installs

A project lists `@vx-foundation/core`, and `@vx-foundation/server` when it has a backend. The command, the compiler, the router, the runtime and the widgets come with the framework. Everything else is installed by the project that uses it, by its short name: `vx add icons`, `vx add devtools`, `vx add data`, `vx add cache`, `vx add pwa`, `vx add testing`, `vx add react`, `vx add vue`, `vx add svelte`. `vx add` installs the package at the version of the framework the project has. `@vx-foundation/icons` is a core-tier package that is optional to install: a view that shows an icon by name in a project without it stops the build with `VX_OPTIONAL_PACKAGE_REQUIRED`.

## Using an experimental package

A new application installs stable packages only. `core` loads the experimental packages it can work with on demand:

- configuring `designSystemProvider` or `designSystemSecurity` needs `@vx-foundation/design-system-providers`, `@vx-foundation/design-system-security`, and, for remote sources, `@vx-foundation/design-system-acquisition`;
- an organization policy, set through `organizationPolicy` or any `VX_ORGANIZATION_*` variable, and the `vx governance:*` commands need `@vx-foundation/governance`;
- `vx release:*` and `vx publish` need `@vx-foundation/release`.

When the package is missing, the feature stops with `VX_OPTIONAL_PACKAGE_REQUIRED` and names the package to install. A requested organization policy never falls back to running without it.
