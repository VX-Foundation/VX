# Release management commands

VX exposes:

```text
release:check [root]
release:snapshot [root]
```

## `release:check`

Options:

```text
--channel <channel>   canary | next | stable, default next
--baseline <file>     override API baseline path
--json                print the result as JSON
```

The command validates package policy across the root, `packages/*`, and `apps/*`; checks stabilization/readiness criteria; builds the current public API snapshot; and compares it with the baseline when available.

A stable release requires an API baseline and also requires `VX_STABLE_CI_VERIFIED=true` in the current implementation. Readiness criteria required for the selected channel must have an accepted status such as `complete`, `automated`, or `external-automated`; declared evidence files for completed criteria must exist.

## `release:snapshot`

`release:snapshot` writes the current public API snapshot. `--out` overrides the path; otherwise the release policy's `apiBaseline` or `release/api-baseline.json` is used.

A snapshot is an explicit compatibility baseline operation. It should not be used to erase an unintended breaking change without review.
