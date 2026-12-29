# Versioning and Distribution Tags

VX follows Semantic Versioning for every public package. The canonical release metadata lives in `release/version.json`; package manifests and generated release documents are derived from it.

## Historical baseline

The unpublished internal baseline was `0.1.0`, and the first VX Foundation public line began at `0.1.1`. Historical versions remain in changelogs and migration documents and are not synchronization targets.

## Current unstable line

The current synchronized framework version is `0.4.0` on the `release` release channel. All public `@vx-foundation/*` packages use the same version:

- `0.4.0-canary.<revision>.<sequence>` under `canary`;
- `0.4.0-next.<sequence>` under `next`;
- `0.4.0` itself under `latest`, through the `release` channel, while VX is in 0.x;
- `1.0.0` under `latest` only after the stable gate passes.

The active compatibility line is VX 0.4. Private repository applications follow the same framework version so integration drift is detected before publication. Template projects keep their own initial project version, while their VX dependencies are replaced with `^0.4.0` when generated.

## Freeze baseline

`pnpm version:sync` synchronizes version surfaces but never rewrites `release/spec-freeze.json` or `release/api-freeze.json`. Freeze manifests are trust baselines, not generated side effects of versioning. After reviewing an intentional specification or public API baseline change, run `pnpm freeze:update` explicitly and commit the reviewed baseline change with its rationale.

## Compatibility

The public API baseline records exported entrypoints and declarations. A release is rejected when its version change is smaller than the detected compatibility impact. Internal source paths are never public contracts.

## Changesets

Every user-visible public package change requires a Changeset. The public package set is configured as one fixed Changesets group, and `pnpm version-packages` adopts the resulting root version into `release/version.json` before regenerating every derived version surface.
