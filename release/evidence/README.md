# Stable Release Evidence

This directory accepts only completed, reviewable evidence. Do not commit empty templates or fabricated records.

VX 1.0 stable readiness expects:

- `external-audit.json` with auditor identity, scope, dates, findings, remediation, and public report integrity;
- `public-benchmarks.json` with exact framework versions, source revisions, environment, raw-result integrity, and reproducibility instructions;
- `production-applications.json` with the official application deployments, operating periods, incident summaries, and release versions.

Enterprise-governed release pipelines may additionally archive:

- `governance-evidence.json`, verified from the externally pinned bootstrap trust chain;
- `governance-checkpoint.json`, witness-threshold proof of the committed policy/trust epoch and audit-history head;
- `governance-release-attestation.json`, release-attestor-threshold proof binding governance evidence/checkpoint, release subjects, SBOM, and VX provenance.

These enterprise files are cryptographic release evidence, not substitutes for the stable-readiness evidence above. Signing keys and distribution credentials must remain outside the repository and outside generated evidence.

The stable gate rejects missing, incomplete, or unverifiable required readiness evidence.
