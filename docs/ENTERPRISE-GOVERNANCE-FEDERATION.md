# VX Enterprise Governance Federation — Phase 9

Phase 9 extends VX enterprise governance from threshold signing to explicit failure-domain federation and independently auditable publication.

## 1. Global quorum plus regional quorum

Every governed role may define a normal `threshold` and an optional `federation` policy. Under normal operation a valid artifact must satisfy both. A region has its own signer set and threshold; `regionThreshold` controls how many regions must independently satisfy their threshold. The only core exception is the governed release emergency path described below: it can waive release-attestor regional diversity, never the global release threshold.

A signer identity can belong to only one region inside a role. VX also fingerprints Ed25519 public-key material inside each role and rejects different signer identities that alias the same cryptographic key. This prevents identity aliases from manufacturing independent quorum or regional diversity.

```json
{
  "authority": {
    "threshold": 2,
    "federation": {
      "regionThreshold": 2,
      "regions": {
        "us-east": { "signers": ["root-a", "root-b"], "threshold": 1 },
        "eu-west": { "signers": ["root-c"], "threshold": 1 }
      }
    }
  }
}
```

The same model is available for policy authority, transparency witnesses, release attestors, offline root ceremony authority, and break-glass authority.

## 2. Offline root ceremony

Trust-root rotation is no longer only an operational bundle-signing event when `rootCeremony` is configured. A distinct offline authority must authorize the exact candidate trust-store fingerprint.

A ceremony commits to organization, policy epoch, previous trust epoch, next trust epoch, candidate fingerprint, timestamp, and ceremony ID. It must satisfy the previous trust store's ceremony threshold/federation before the operational policy authority can complete the bundle transition.

This separates day-to-day policy authority from high-impact trust-root custody.

## 3. HSM/KMS provider signing

The governance library exposes `GovernanceSigningProvider`. The provider receives canonical payload bytes and returns an Ed25519 signature. VX does not need a private-key path.

Provider-backed variants exist for policy/bundle authorization, root ceremonies, transparency checkpoints, break-glass authorization, and release attestation. Provider-specific key identifiers remain non-secret metadata; private-key custody stays behind the adapter boundary.

The generic interface is intentional: AWS KMS, cloud HSMs, PKCS#11 services, Vault Transit, or internal signing services should be implemented as adapters rather than embedded network/credential logic inside governance core.

## 4. Governed break-glass

Break-glass is a signed artifact, not a boolean bypass. It contains a unique ID, issue/expiry timestamps, organization and active policy/trust epochs, explicit scopes, incident ticket, reason, and authority signatures.

VX enforces a centrally configured maximum TTL and optional regional quorum. Expired, future, wrong-epoch, wrong-scope, duplicate-signer, or tampered authorizations fail closed.

When included in CI/release evidence, the exact break-glass digest is committed into the evidence and release attestation. This makes emergency use attributable and auditable instead of invisible.

The VX core directly consumes the `release` scope as a narrowly bounded emergency mechanism: after the normal global release N-of-M threshold has already been met, a valid independently authorized `release` break-glass may waive only the release-attestor regional-diversity requirement. It cannot lower the global threshold, change epochs, bypass signature validation, or authorize a release without being digest-bound to the release attestation. The other scopes are authorization contracts for enterprise control-plane adapters; they are not implicit bypasses inside policy distribution or transparency verification.

## 5. Append-only Merkle transparency log

The Phase 9 transparency log is a sequence of canonical entries containing index, timestamp, organization, artifact kind, and artifact digest. Leaves and internal nodes use separate SHA-256 domains. CLI append operations commit the semantic digest defined by the governance artifact itself, not a raw file-byte hash, so canonical reserialization does not break audit linkage.

The API supports:

- deterministic tree roots;
- witness-signed tree checkpoints;
- inclusion proofs for a specific artifact;
- consistency proofs between an old and new tree size.

An inclusion proof answers “was this policy bundle published under this signed tree head?”. A consistency proof answers “does this newer tree contain the complete old tree unchanged?”.

Governance evidence requires a checkpoint and inclusion proof together and verifies that the included leaf is the active policy bundle. Checkpoint/evidence/release timestamps are ordered fail-closed, while historical verification evaluates expiry at the artifact's signed time instead of retroactively invalidating evidence after a policy or emergency authorization later expires.

## 6. CLI operations

Phase 9 adds commands for:

- `governance:root-ceremony:create|authorize|verify`
- `governance:break-glass:create|authorize|verify`
- `governance:transparency-log:append`
- `governance:transparency-log:checkpoint|authorize|verify`
- `governance:transparency-log:inclusion:create|verify`
- `governance:transparency-log:consistency:create|verify`

`governance:verify` can consume a transparency-log checkpoint, its inclusion proof, and a break-glass authorization when producing evidence. Governed release verification requires the referenced evidence and bootstrap trust store and revalidates the complete evidence chain before trusting its digest bindings.

## 7. Operational rule

The transparency log and its witness checkpoints should be hosted independently from the application repository and preferably independently from primary policy authority infrastructure. Root-ceremony private keys should remain offline or HSM-backed. Break-glass keys should use a separate custody path and short TTLs.

Phase 9 provides cryptographic data structures and verification contracts; durable multi-region storage, network replication, and a specific vendor HSM/KMS adapter remain deployment concerns rather than hard-coded framework dependencies.
