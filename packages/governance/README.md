# @vx-foundation/governance

> **Stability: experimental.** Published for evaluation. Its API can change or be removed in any release. See the [stability policy](https://github.com/VX-Foundation/vx/blob/main/docs/STABILITY.md).

Distributed enterprise governance for VX 1.0: signed policy distribution, monotonic policy/trust epochs, cumulative revocation, federated quorum, offline ceremonies, replicated transparency, managed HSM/KMS custody, signed gossip, persistent recovery state, operational alerts, evidence bundles, and release attestation.

The package remains compatible with the Phase 6 direct signed-policy contract and Phase 7/8 distributed trust stores. Federation remains opt-in: when `federation` is absent, the global threshold is the complete quorum rule. When federation is configured, **both** global threshold and regional quorum must be satisfied.

## Phase 11 trust boundaries

- **Policy authority** signs ordinary policy bundles under the previously trusted authority state.
- **Root ceremony authority** independently authorizes normal trust-root rotation when configured.
- **Recovery authority** is pre-provisioned for authority loss/compromise/disaster. Its keys cannot reuse normal policy-authority key material.
- **Transparency witnesses** sign Merkle checkpoints.
- **Transparency-service replicas** independently acknowledge the same witness-signed checkpoint; replica quorum is distinct from witness quorum.
- **Release attestors** sign release attestations bound to governance evidence/SBOM/provenance.
- **Break-glass authority** issues short-lived scoped emergency authorizations that must be explicitly consumed and digest-bound.

## Disaster recovery

A recovery ceremony is bound to the exact last-known-good bundle, optional last-known-good transparency checkpoint, old/new trust epochs, incident reason/ticket, and candidate trust-store fingerprint. It advances exactly one trust epoch.

Recovery is intentionally different from ordinary rotation. When a valid recovery ceremony is present, VX does not require the unavailable/compromised previous policy authority to authorize the transition. Instead, the independent recovery quorum authorizes the trust change and the recovering bundle must satisfy the **candidate trust store's own authority threshold/federation**. Without a recovery authority pre-provisioned in the previous trust state, this path is unavailable.

## Replicated transparency and anti-equivocation

Phase 10 adds independently signed replica receipts over witness-signed Merkle checkpoints. Replica quorum and optional regional federation prove that multiple service instances have acknowledged the same checkpoint; `maxLagEntries` provides a fail-closed freshness bound when a control plane supplies a minimum acceptable tree size.

Signed checkpoint progression additionally requires an RFC6962 consistency proof. A separate equivocation proof records the stronger failure case where one or more trusted witnesses signed different roots for the same organization and tree size.

## HSM/KMS and remote signing

`GovernanceSigningProvider` remains the provider-neutral signing boundary. Phase 10 adds locally verified HSM/KMS wrappers and a challenge-bound remote-signing protocol.

Remote requests include a unique request ID, bounded expiry, random 256-bit-or-stronger challenge, signer/key identity, exact payload bytes, and SHA-256 payload digest. Responses must echo all bindings, and VX verifies the returned Ed25519 signature locally against the configured public key. A remote service therefore cannot become trusted merely because it returned HTTP/application data.

Private key material does not need to enter VX or the project filesystem when using external custody.

## Fail-closed guarantees

Trust-store fingerprint changes require an exact one-step `trustEpoch` advance. Normal rotations use the previous authority plus root ceremony when configured; recovery transitions use the independent recovery authority plus the candidate authority. A bundle cannot carry root and recovery ceremonies simultaneously.

Replica receipts cannot replace witness signatures, witness signatures cannot replace replica quorum, and break-glass does not erase global release quorum. Historical evidence continues to be evaluated at its signed generation time so later expiry does not invalidate a previously valid audit record.

## Managed trust infrastructure

Phase 11 exposes provider adapters for `aws-kms`, `azure-key-vault`, `gcp-kms`, `vault-transit`, and `pkcs11` without adding those vendor SDKs to the governance TCB. Infrastructure code supplies a `ManagedEd25519SigningClient`; VX supplies the exact payload, SHA-256 digest, request ID, provider kind, and non-secret key ID. Every returned raw 64-byte Ed25519 signature is verified locally against the configured public key.

The adapter contract intentionally does **not** accept private-key bytes, cloud credentials, HSM PINs, Vault tokens, or filesystem key paths. Provider configuration and credential acquisition remain the responsibility of the deployment control plane. VX does not downgrade to another signature algorithm when an external service cannot provide the configured Ed25519 contract.

## Transparency HTTP and gossip

`createOrganizationTransparencyHttpServer` exposes a narrow HTTP surface for health, bounded log reads, append, signed checkpoints, inclusion proofs, and consistency proofs. The service requires an active trust store, checks the configured checkpoint signer against the transparency-witness domain, and locally verifies its signature. Writes require an explicit `authorizeWrite` callback and storage must implement atomic `appendIfNext`; there is no implicit anonymous-write mode. The built-in in-memory store is intended for tests and single-process embedding, while production deployments should provide durable replicated storage implementing the same append-only contract.

Replica gossip is separately signed with the `transparencyService` key domain. Same-size checkpoints with different roots are rejected as split view. Different sizes are accepted only when a supplied RFC6962 consistency proof verifies the append-only progression.

## Persistent recovery operations

The Phase 10 recovery ceremony remains the cryptographic authority. Phase 11 adds an operational state machine on top: `authorized → applying → committed|aborted`. Revisions and digests are chained, timestamps are monotonic, terminal states cannot reopen, and `committed` requires the recovered bundle digest. File persistence uses compare-and-swap against the previously observed digest and atomic replacement, so stale recovery workers cannot silently overwrite a newer state.

## Security operations

Operational audit records are append-ordered and hash chained. The alert evaluator emits stable fingerprints for warning/high/critical events such as transparency split view, replica lag, remote-signing failure, recovery abort, and break-glass use. These records are diagnostics/evidence only: they do not receive authority to mutate policy, trust roots, or release quorum.

Documentation: https://vx.veellv.tech/packages/governance
