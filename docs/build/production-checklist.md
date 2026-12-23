# Production build checklist

- [ ] Run the supported Node/package-manager/toolchain versions with a locked dependency graph.
- [ ] Confirm the selected adapter supports every required route/render/cache capability.
- [ ] Keep `deterministic` and `reproducible` enabled unless there is a documented reason not to.
- [ ] Decide whether CI supplies `SOURCE_DATE_EPOCH` explicitly.
- [ ] Review `vx.capabilities.json` for deployment-semantic decisions.
- [ ] Review `vx.bundle-analysis.json` and establish intentional chunk budgets.
- [ ] Enable `chunkPolicy.enforce` only after thresholds are accepted release policy.
- [ ] Review `vx.build.json` source/artifact fingerprints as release evidence.
- [ ] Keep hidden source maps out of public static hosting unless intentionally published.
- [ ] Verify browser builds contain no `process.env` leakage.
- [ ] Verify edge builds contain no Node-only output when using edge targets.
- [ ] Keep custom adapters and view transformers pinned, reviewed, and governed.
- [ ] Verify `public/`, SRI, responsive image, favicon, and asset manifests through the Assets manual.
- [ ] Verify Design System locks/signatures when governed design sources are enabled.
- [ ] Run `vx check`, lint/tests, and the normal release gates before deployment.
