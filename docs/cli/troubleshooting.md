# CLI troubleshooting

## `--overwrite` replacement fails

VX refuses implicit replacement. Pass `--overwrite` (or confirm overwrite in the interactive prompt) to opt in. The replacement is staged and rollback-protected; symlink or non-directory targets are rejected rather than followed or removed.


## `server.host` does not change `vx dev`

Current Core does not forward `server.host` to the dev-server options. This is a framework implementation limit, not a CLI syntax problem.

## `vx doctor` accepts my Node version but package installation warns about engines

`doctor` currently checks only Node major `>=20`, while `@vx-foundation/core` declares the stricter supported range `>=22.11.0 <23 || >=24.11.0 <25`. Follow the package engine contract.

## `pnpm install` stops with `ERR_PNPM_IGNORED_BUILDS`

pnpm 11 stops an installation until the project says, for each dependency that has an install script, whether the script may run. The only such dependency of a VX project is `esbuild`, and it works without its script. A project created with pnpm has the answer in `pnpm-workspace.yaml`:

```yaml
allowBuilds:
  esbuild: false
```

A project created before 0.4.0, or created with another package manager and later moved to pnpm, does not have the file: add it with these two lines. Inside a pnpm workspace the setting belongs to the `pnpm-workspace.yaml` of the workspace root, so `vx new` writes nothing there. When a package you add brings an install script of its own, pnpm names it and waits for a line in the same list.

## `vx doctor` fails on `VX packages`

Every `@vx-foundation/*` package is released together under one version, and they are built to work with each other at that version only. `doctor` reads the version that is really installed of each VX package the project declares and fails when one differs from `@vx-foundation/core`, for example an adapter left behind after the core was updated by hand:

```text
FAIL VX packages: @vx-foundation/react 0.2.0 does not match @vx-foundation/core 0.4.0. Run 'vx update' to bring every VX package to the same version.
```

Run `vx update`, which moves every VX package of the project to the same release. The check also fails when a package is declared but not installed, and names the install command. A project that was not installed at all is not blocked. The packages the core brings by itself (compiler, bundler, router) always have the version of the core and need no check.

## `vx doctor` prints `NOTE VX stability`

The project lists a VX package that carries no compatibility promise: an experimental package, which may change or be removed in any release, or an internal one, which comes with `@vx-foundation/core` and is not meant to be listed. The note does not fail the command. See [Stability](../STABILITY.md).

## `vx lint --fix` prints compiler errors but exits successfully

The current final failure gate is skipped when `--fix` is set. Use `vx check` and/or `vx lint` without `--fix` in CI after formatting.

## `vx add ... --no-install` fails during lock synchronization

Skipping install does not skip `vx.lock` synchronization. The lock builder expects declared packages to exist under `node_modules`; a newly added, not-yet-installed package can therefore fail the transaction.

## `vx test --kind ...` says a layer is skipped

The requested layer maps to a package script. Non-base layers that the project did not configure are skipped with a warning. Add the corresponding script if that test layer is required.

## Running `packages/core/bin/vx.js` from source says the CLI is not built

The source binary loads `dist/cli.js`. Build the CLI package first. Published package usage should already include `dist`.
