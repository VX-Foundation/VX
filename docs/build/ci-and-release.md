# CI and release builds

A production release should treat build metadata as evidence, not just console output.

Recommended flow:

```text
package-manager lock verification
        ↓
vx check / lint / tests
        ↓
Design System verify/lock policy
        ↓
vx build
        ↓
inspect vx.capabilities.json
inspect vx.bundle-analysis.json
record vx.build.json
        ↓
deployment/package/release evidence
```

## Reproducible environments

For stronger reproducibility:

- pin Node and package-manager versions;
- enforce the dependency manager lockfile;
- keep build plugins/transformers/adapters pinned and governed;
- provide a stable `SOURCE_DATE_EPOCH` if release policy requires a specific epoch;
- run in isolated CI without mutable ambient inputs;
- keep source maps according to the release/observability policy;
- enforce chunk budgets only after baselines are accepted.

The bundler's reproducibility check supplements these controls; it does not replace them.
