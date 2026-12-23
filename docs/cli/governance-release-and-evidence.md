# Governance release attestation and evidence

## Evidence verification

```text
governance:evidence:verify <file>
```

The optional `--bootstrap-trust-store` verifies an embedded distribution chain from external bootstrap trust.

## Governed release attestation

```text
governance:release:attest
governance:release:authorize <file>
governance:release:verify <file>
```

Attestation can bind:

```text
governance evidence
bootstrap trust
transparency checkpoint
SBOM
release provenance
release subjects
release-attestor signature
```

`--sbom-format` accepts `spdx-json` or `cyclonedx-json`. `--subject` is a comma-separated set of `name=path` release subjects.

Authorization adds another release-attestor signature. Verification checks attestor quorum and the evidence/checkpoint bindings using the supplied enterprise trust inputs.

This governance release attestation is distinct from the package-level `vx publish` provenance/signature files; organizations can use both layers.
