# Maintenance Policy

## Supported environments

VX 0.2 targets maintained Node.js 22 and 24 LTS lines, modern evergreen browsers, and the deployment adapters documented in `docs/guides/deployment.md`.

## Release cadence

- Canary releases may be created from reviewed commits for early validation.
- Next releases collect compatible changes and migration notes during stabilization.
- Stable releases use Semantic Versioning and require all VX 1.0 readiness evidence.

## Security and fixes

Critical security fixes take priority over feature work. The newest VX 0.x release, the one a plain install gets, receives fixes according to `SECURITY.md`; earlier 0.x releases are superseded by it. Release candidates under `next` and canary builds are not supported.

## Deprecation

Public APIs are deprecated before removal whenever technically possible. Deprecations require a diagnostic, replacement guidance, migration metadata, and a SemVer-compatible release path.

## End of life

Support windows and end-of-life dates are announced in release notes and `docs/SUPPORT-POLICY.md`. A release line is not silently abandoned.

## Enterprise recovery operations

Organizations using distributed governance should test recovery ceremonies, transparency replica quorum, remote-signing availability, and last-known-good checkpoint restoration as part of disaster-recovery exercises. Recovery authority and policy authority must use separate key material and custody paths. Operators should retain independently replicated checkpoints/receipts so recovery can be audited without trusting the failed primary control plane.

For Phase 11 enterprise deployments, operators should continuously compare signed transparency gossip across independent replicas/regions, persist recovery state on durable authority-controlled storage, export operational audit records to an independent retention system, and keep managed signing credentials/session material outside VX process configuration. See `docs/ENTERPRISE-GOVERNANCE-OPERATIONS.md`.
