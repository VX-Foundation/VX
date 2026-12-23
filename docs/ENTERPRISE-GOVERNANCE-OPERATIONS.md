# Enterprise Governance Operations — Phase 11

Phase 11 operationalizes the Phase 7–10 trust contracts without moving private keys, cloud credentials, or policy authority into the VX application process.

## Managed signing boundary

VX exposes managed Ed25519 adapters for AWS KMS, Azure Key Vault, GCP KMS, Vault Transit, and PKCS#11 integration layers. The adapter names identify the deployment boundary; the vendor SDK/session is supplied by infrastructure code through `ManagedEd25519SigningClient` and is not a dependency of `@vx-foundation/governance`.

The client receives only the exact payload bytes, SHA-256 payload digest, request ID, provider kind, and non-secret key ID. It returns a raw Ed25519 signature and may echo the key ID. VX rejects key-ID substitution, non-64-byte signatures, and any signature that fails local verification against the pinned public key.

Do not pass cloud access keys, Vault tokens, HSM PINs, PKCS#11 sessions, or private-key material through governance documents. Credential acquisition and rotation belong to the deployment identity/control plane.

## Transparency service

`createOrganizationTransparencyHttpServer` provides a small service surface:

- `GET /healthz`
- `GET /v1/entries?from=&limit=`
- `POST /v1/entries`
- `GET /v1/checkpoint`
- `GET /v1/proofs/inclusion?index=&treeSize=`
- `GET /v1/proofs/consistency?firstSize=&secondSize=`

The service requires the active trust store, rejects a checkpoint signer that is not a configured transparency witness, and locally verifies each checkpoint signature. Writes always call `authorizeWrite`; an omitted/permissive implicit authorization mode does not exist. Request bodies and query ranges are bounded, responses are `no-store`, and append storage must atomically reject any index other than the current tree size.

The bundled in-memory store is a test/embedding primitive. Production service deployments should implement `OrganizationTransparencyHttpStore` on durable replicated storage with an atomic append-if-next transaction.

## Gossip and split-view detection

Each transparency replica can gossip a witness-signed checkpoint using its independent `transparencyService` identity. Verify both the checkpoint witness quorum and the replica gossip signature.

For the same tree size, different Merkle roots are a split view and fail immediately. For different tree sizes, the verifier requires an RFC6962 consistency proof before accepting the newer view. Operators should exchange gossip across failure domains and alert on any split-view error.

## Recovery state machine

A Phase 10 recovery ceremony authorizes disaster recovery cryptographically. Phase 11 adds durable operational progression:

`authorized → applying → committed`

or

`authorized|applying → aborted`

`committed` and `aborted` are terminal. `committed` requires the recovered bundle digest and can also bind the published transparency checkpoint digest. Revisions carry the previous-state digest and timestamps must strictly increase.

`writeOrganizationRecoveryStateFile` performs compare-and-swap using the digest observed by the caller and writes through a temporary mode-0600 file followed by atomic rename. A stale controller therefore cannot overwrite a newer recovery revision silently.

For independent audit, emit each state transition into the operational audit trail or an external evidence store; the state file itself is operational coordination, not a replacement for signed recovery ceremonies or transparency publication.

## Security operations

`OrganizationOperationalAuditRecord` is an ordered hash-chain format for governance security events. Built-in event classes cover transparency split view/lag, remote-signing failure, recovery progression/abort, and break-glass use.

`evaluateOrganizationSecurityAlerts` turns warning/high/critical records into stable alert fingerprints. High/critical events are surfaced by default; callers may include warnings. The evaluator is intentionally side-effect free so organizations can route the resulting alerts to their SIEM/pager without granting VX network credentials.

## CI gate

Run:

```sh
node scripts/verify-enterprise-governance-phase11.mjs
```

The gate verifies managed-signing key/signature substitution failures, consistency-required gossip progression, split-view rejection, recovery-state terminal and stale-CAS failures, operational-audit tampering, and authenticated bounded HTTP transparency behavior.
