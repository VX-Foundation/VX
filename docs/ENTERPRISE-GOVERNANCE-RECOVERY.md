# VX Enterprise Recovery & Replicated Transparency — Phase 10

Phase 10 extends the Phase 9 federation model with disaster-recovery authority, replicated transparency verification, anti-equivocation evidence, and locally verified external signing. The goal is to survive primary authority/control-plane loss without turning recovery into a quorum bypass.

## 1. Recovery is a separate trust domain

An organization may provision `recovery` policy in its trust store with its own public keys, threshold, and optional federation. Recovery key material must be cryptographically distinct from policy-authority keys. Separate signer names that resolve to the same Ed25519 public key are not independent authorities.

The recovery authority should use a custody path independent from the primary policy control plane: offline media, isolated HSM partitions, a separately administered KMS account, or another equivalent boundary.

## 2. Recovery ceremony

A recovery ceremony authorizes one exact trust transition. It commits to:

- organization;
- active policy epoch;
- previous and candidate trust epochs;
- last known good policy-bundle hash;
- optional last known good transparency checkpoint digest;
- exact candidate trust-store fingerprint;
- recovery reason and incident ticket;
- ceremony timestamp and recovery identifier.

Only an exact `trustEpoch + 1` transition is accepted. The ceremony must satisfy the previous trust store's recovery threshold/federation and must not predate the state it claims to recover.

A recovery ceremony does **not** make the recovered policy bundle trusted by itself. In the recovery path the trust-transition authorization comes from the recovery authority, then the recovered bundle must satisfy the **candidate trust store's policy-authority quorum**. This allows real recovery when the old policy authority is unavailable while preventing recovery from silently lowering the new authority requirements.

Normal trust rotation continues to use the previous authority/root-ceremony rules. Normal and recovery ceremonies cannot be combined on the same transition.

## 3. Recovery CLI

Create a ceremony draft for the candidate trust store:

```bash
vx governance:recovery:create candidate-trust.json \
  --distribution active-distribution.json \
  --reason authority-loss \
  --ticket INC-2026-0042 \
  --out recovery.json
```

Add independent recovery signatures:

```bash
vx governance:recovery:authorize recovery.json \
  --trust-store previous-trust.json \
  --signer recovery-b \
  --signing-key /secure/recovery-b.pem
```

Verify the completed ceremony:

```bash
vx governance:recovery:verify recovery.json \
  --trust-store previous-trust.json
```

Private-key file options are intended for controlled/offline tooling. Production custody should prefer provider-backed HSM/KMS/remote signers.

## 4. Replicated transparency service

Phase 9 witness checkpoints establish signed Merkle tree heads. Phase 10 adds independent transparency-service replicas. Each replica produces a signed receipt bound to the organization, checkpoint digest, tree size, root hash, and receipt time.

The active trust store defines transparency-service keys, threshold, optional regional federation, and `maxLagEntries`. Verification requires the configured quorum/federation and rejects stale receipts beyond the permitted lag. Replica quorum therefore proves that multiple independently trusted service instances observed the same signed checkpoint.

Operational storage/transport remains deployment-specific; the VX core verifies the cryptographic receipt contract rather than embedding a particular database or cloud provider.

## 5. Append-only checkpoint progression

`governance:transparency-progression:verify` verifies both witness-signed checkpoints and the RFC 6962 consistency proof linking the older tree root to the newer tree root. A newer tree is accepted as append-only progression only when the proof exactly matches the two signed sizes and roots.

```bash
vx governance:transparency-progression:verify \
  checkpoint-100.json checkpoint-150.json consistency-100-150.json \
  --trust-store active-trust.json
```

## 6. Equivocation evidence

If two valid witness checkpoints for the same organization and tree size contain different roots and share at least one witness signer, VX can construct a deterministic equivocation proof. This converts split-view behavior into a portable signed-audit artifact rather than a transient monitoring alert.

```bash
vx governance:transparency-equivocation:prove left.json right.json \
  --trust-store active-trust.json \
  --out equivocation.json

vx governance:transparency-equivocation:verify equivocation.json \
  --trust-store active-trust.json
```

Equivocation proofs should be stored outside the suspected transparency service and escalated through the organization's incident process.

## 7. Remote signing protocol

Remote signing uses a challenge-bound request/response contract. A request commits to the exact payload bytes and SHA-256 digest, signer/key identifier, unique request ID, issue/expiry time, and a cryptographically random challenge. Responses must echo those bindings.

VX then verifies the returned Ed25519 signature **locally** against the configured public key and the exact original bytes. A remote service cannot make VX trust a signature merely by returning `success`. Expired responses, request-ID changes, challenge changes, payload-digest changes, signer/key changes, or invalid signatures fail closed.

Requests are intentionally short lived and payload bounded. Network authentication, mTLS, cloud IAM, retry strategy, and transport availability belong to the adapter/control-plane boundary; cryptographic response verification remains inside governance core.

## 8. HSM/KMS adapters

`createHsmGovernanceSigningProvider` and `createKmsGovernanceSigningProvider` accept an injected signing delegate plus the expected public key. Private key bytes never need to enter VX. Every produced signature is locally verified before the provider returns it to governance.

Adapters can wrap PKCS#11, cloud KMS, Vault Transit, internal signing services, or other enterprise custody systems. Provider credentials and private material must not be committed to repositories or evidence bundles.

## 9. Disaster-recovery runbook

A recommended recovery sequence is:

1. Freeze normal policy publication and preserve the last known good distribution/history/checkpoint.
2. Establish the candidate trust store and new policy authority using independently controlled key material.
3. Create a recovery ceremony bound to the preserved state and candidate fingerprint.
4. Satisfy the previous trust store's recovery threshold/federation.
5. Create the recovering bundle with exact next trust epoch and the recovery ceremony.
6. Satisfy the candidate trust store's authority threshold/federation on that bundle.
7. Verify the complete distribution from the original bootstrap trust root through the recovery transition.
8. Publish a new witness checkpoint, gather transparency replica receipts, and verify append-only progression from the last known good checkpoint.
9. Produce new CI/release evidence and retain the recovery/equivocation/replica artifacts for audit.
10. Revoke compromised keys in the next governed epoch and complete the incident record.

At no point should an operator lower the configured policy threshold merely because the primary control plane is unavailable.
