# VX 1.0 Stable readiness evidence

VX 1.0 Stable is deliberately fail-closed for evidence that cannot be proven by repository unit tests alone.

Five criteria are `evidence-gated`, not manually marked complete:

- **Native PWA installation device lab.** Android Chrome, Windows Edge and macOS Safari must each prove user-triggered installation, standalone launch, uninstall/reinstall, installed update and offline launch. Referenced captures are SHA-256 checked.
- **Independent external audit.** The repository must contain the audit report used for the release evidence; its SHA-256 must match the evidence record, auditor independence must be stated, and no open High/Critical finding is permitted.
- **Reproducible native public benchmarks.** Stable CI runs the complete framework-native public suite, preserves every raw result, binds it to the clean release revision and suite digest, and transports the results as a release artifact.
- **Official applications in production.** Dashboard, commerce and collaboration require HTTPS production deployments, at least three successful observations each and at least 30 real calendar days between first and latest observation.
- **Canary/next stabilization.** Canary requires at least three releases over at least 14 calendar days. Next requires at least three releases over at least 30 calendar days and zero open High/Critical incidents. Each release log entry is content-integrity checked.

These gates cannot be satisfied by changing `release/v1-readiness.json` from `pending` to `complete`. The criteria use a stable `evidence-gated` status and the release verifier executes the corresponding material evidence verifier.

As a consequence, implementation of P1-G.3 does **not** mean VX 1.0 is Stable today. The mechanism is complete; real-world evidence and elapsed time must actually exist before `release:stable:check` can pass.
