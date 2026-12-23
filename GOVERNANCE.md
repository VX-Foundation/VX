# VX Governance

VX is maintained by Veelv under a maintainer-led, RFC-governed model.

## Decision classes

- Routine fixes are approved through pull-request review.
- Public API, language, compiler semantic, security-boundary, package-format, and compatibility changes require an accepted RFC.
- Emergency security fixes may be merged under embargo and documented after disclosure.
- Stable release promotion requires the objective gates in `release/v1-readiness.json`; no maintainer can waive them by declaration.

## Maintainer responsibilities

Maintainers protect compatibility, review security impact, keep specifications and implementations synchronized, enforce the module-size policy, publish transparent release notes, and recuse themselves when conflicts of interest affect a decision.

## Appeals

A rejected proposal may be revised with new evidence. Governance disputes are documented and resolved by the maintainers after allowing affected contributors to present their reasoning.

## Enterprise policy governance

The VX technical governance model includes signed organization policy for enterprise builds. Organization policy, artifact approvals, and cryptographic trust roots are separate concepts. CI may externally require a signed policy with `VX_ORGANIZATION_POLICY_FILE`, `VX_ORGANIZATION_TRUST_STORE_FILE`, and `VX_ORGANIZATION_POLICY_REQUIRED=1`; project code cannot disable an externally supplied policy.

The external trust store authenticates the organization policy and can independently pin artifact trust roots for plugin releases and Design System attestations. An allowed signer identifier without its centrally pinned artifact public key is not trusted in enterprise profiles.

`vx governance:audit` provides a non-secret policy summary. `vx governance:verify` is the policy-driven CI gate. See `docs/ORGANIZATION-GOVERNANCE.md` for profiles and enforcement semantics.

Phase 10 adds a separately provisioned recovery authority for disaster recovery, replicated transparency receipts, anti-equivocation evidence, and locally verified remote/HSM/KMS signing. Recovery does not lower authority quorum: a recovery ceremony authorizes only the trust transition, while the recovered bundle must satisfy the candidate trust store's authority policy. See `docs/ENTERPRISE-GOVERNANCE-RECOVERY.md`.

Phase 11 adds managed custody adapters, signed transparency gossip, a bounded HTTP transparency-service surface, a persistent CAS recovery state machine, and tamper-evident operational alert records. These operational components do not become policy authorities: all policy/trust/release decisions continue to be verified against the previously established governance trust domains. See `docs/ENTERPRISE-GOVERNANCE-OPERATIONS.md`.
