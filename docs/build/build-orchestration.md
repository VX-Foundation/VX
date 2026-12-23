# Build orchestration

`build(input)` in `packages/bundler/src/build.ts` is the lower-level orchestrator.

Its order is significant:

1. Validate and normalize `BuildOptions`.
2. Compute the source fingerprint.
3. Reuse a valid incremental result when source and artifact fingerprints still match.
4. Record whether the previous output can serve as a reproducibility comparison baseline.
5. Remove and recreate `outDir`.
6. Set a deterministic `SOURCE_DATE_EPOCH` when requested and when the process did not already define one.
7. Run either application targets or library mode.
8. Run bundle analysis when enabled.
9. Compute the artifact fingerprint.
10. Enforce the reproducibility comparison when a valid prior baseline exists.
11. Write `vx.build.json`.
12. Persist `.vx/cache/build.json` when incremental builds are enabled.

## Application orchestration

Application builds first create the Router `ApplicationGraph` and fail on route diagnostics. Adapter capabilities are evaluated **before Vite target builds**. Then browser/server/edge targets are compiled as requested. After compilation, VX writes the route manifest, verifies browser/edge output, runs the asset and icon pipelines, and finally executes the deployment adapter.

## Destructive boundary

`validateBuildOptionsInput()` and option normalization happen before `fs.rmSync(outDir)`. This is deliberate: invalid enum/path/budget configuration must fail before the build output directory is deleted.
