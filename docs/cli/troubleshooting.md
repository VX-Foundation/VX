# CLI troubleshooting

## `--overwrite` replacement fails

VX refuses implicit replacement. Pass `--overwrite` (or confirm overwrite in the interactive prompt) to opt in. The replacement is staged and rollback-protected; symlink or non-directory targets are rejected rather than followed or removed.


## `server.host` does not change `vx dev`

Current Core does not forward `server.host` to the dev-server options. This is a framework implementation limit, not a CLI syntax problem.

## `vx doctor` accepts my Node version but package installation warns about engines

`doctor` currently checks only Node major `>=20`, while `@vx-foundation/cli` declares the stricter supported range `>=22.11.0 <23 || >=24.11.0 <25`. Follow the package engine contract.

## `vx lint --fix` prints compiler errors but exits successfully

The current final failure gate is skipped when `--fix` is set. Use `vx check` and/or `vx lint` without `--fix` in CI after formatting.

## `vx add ... --no-install` fails during lock synchronization

Skipping install does not skip `vx.lock` synchronization. The lock builder expects declared packages to exist under `node_modules`; a newly added, not-yet-installed package can therefore fail the transaction.

## `vx test --kind ...` says a layer is skipped

The requested layer maps to a package script. Non-base layers that the project did not configure are skipped with a warning. Add the corresponding script if that test layer is required.

## Running `packages/cli/bin/vx.js` from source says the CLI is not built

The source binary loads `dist/cli.js`. Build the CLI package first. Published package usage should already include `dist`.
