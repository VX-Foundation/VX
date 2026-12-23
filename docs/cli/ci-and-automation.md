# CLI in CI and automation

Prefer non-interactive, explicit commands in CI.

A typical application gate can compose:

```bash
vx doctor
vx check src
vx lint src
vx test --all
vx build
```

Only request test layers that the project configures, or use `--all` knowing that missing non-base test scripts are skipped with warnings.

For release/package work:

```bash
vx release:check --channel next
vx package
vx publish --tag next
```

`vx publish` remains a dry run without `--execute`, which is useful for protected pipelines.

Enterprise policy pipelines can add:

```bash
vx plugins:verify
vx design:verify
vx governance:verify --evidence-out artifacts/governance-evidence.json
```

For stable release checks, the current implementation requires `VX_STABLE_CI_VERIFIED=true` in addition to the other release-readiness criteria.

Avoid interactive `vx new` in automation; use explicit arguments and `--yes`/`--package-manager` when scaffolding is part of a test pipeline.
