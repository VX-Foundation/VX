# VX Enterprise Governance Distribution

VX Phase 8 established distributed threshold authority, cumulative revocation, transparency witnesses, and governed release attestation. **Phase 9 extends this contract with regional federation, offline root ceremonies, HSM/KMS signing providers, governed break-glass, and append-only Merkle transparency proofs.** See `ENTERPRISE-GOVERNANCE-FEDERATION.md` for the Phase 9 operating model.

## Security model

The project repository is never the enterprise trust authority. In distributed `strict` and `locked-down` mode, VX consumes externally managed files for the verified distribution chain, bootstrap trust store, anti-rollback state, and tamper-evident history.

A distribution is a sequence of signed **Organization Policy Bundles**. Each bundle binds:

- `policyEpoch` — monotonically increasing policy generation;
- `trustEpoch` — monotonically increasing trust-root generation;
- a signed Organization Policy v1;
- the candidate Organization Trust Store v1;
- optional policy/plugin/design-system signer revocations;
- `issuedAt` and optional `expiresAt`;
- `previousBundleHash` after the bootstrap bundle;
- one primary Ed25519 authority signature plus optional co-signatures.

The first enterprise bundle starts at policy epoch 1 / trust epoch 1 and is verified against an externally pinned bootstrap trust store. Every later bundle must reference the exact hash of the previous bundle.

## Threshold authority and HA

Phase 8 adds `authority.threshold` to the trust store. The threshold is evaluated against the **previous trusted authority state**, never the candidate trust store carried by the bundle.

For example, with three authority keys and `threshold: 2`, every new policy bundle or trust transition requires two distinct valid authority signatures over the same canonical bundle payload. Signer identities are deduplicated and every declared signature must be trusted and cryptographically valid; an attacker cannot pad quorum with duplicate, unknown, revoked, or malformed signatures.

Co-sign a bundle without changing the payload already signed by the first authority:

```bash
vx governance:bundle:authorize next-bundle.json \
  --signer root-b \
  --signing-key /secure/authority/root-b.pem
```

The complete signed bundle, including its authorization set, is hashed for chain continuity. A signature set therefore cannot be appended to an already-consumed historical bundle without changing the hash expected by the next epoch.

## Trust-root rotation

Trust rotation is dependency-proven, not self-asserted.

If the current authority trusts `root-a`, `root-b`, and `root-c` with threshold 2, a candidate trust epoch introducing `root-d` and `root-e` must still satisfy the 2-of-3 threshold of the previous authority state. Only after the transition is accepted does the candidate threshold/key set become authoritative for later bundles.

This blocks replacement of both policy and trust store followed by self-authorization from newly introduced keys. Policy epochs advance exactly one step through the chain. Trust epochs may stay unchanged or advance by one. Rollback, gaps, forks, same-epoch equivocation, and insufficient quorum fail closed.

Phase 7 stores that omit `authority` remain compatible and use threshold 1.

## Cumulative revocation

A bundle may revoke a signer in one of three domains:

- `policy`
- `plugin`
- `design-system`

Each revocation declares an `effectivePolicyEpoch`. Phase 8 makes revocation **cumulative across the verified distribution chain**. Once a revocation becomes effective it does not disappear because a later bundle omits it. Reusing the same revocation identity with conflicting metadata is rejected as revocation equivocation.

A bundle cannot publish a revocation that claims to become effective after that bundle's own policy epoch. Plugin and Design System public keys revoked at the active epoch are removed before project policy is composed.

Revocation remains independent from later key-set cleanup in a trust rotation. This supports immediate incident response followed by a clean replacement authority snapshot.

## Role separation

Phase 8 separates three cryptographic roles:

1. **Policy authority** — authorizes policy bundles and trust-root transitions using `authority.threshold`.
2. **Transparency witnesses** — independently sign checkpoints using `transparency.publicKeys` and `transparency.threshold`.
3. **Release attestors** — sign governed release attestations using `release.publicKeys` and `release.threshold`.

An organization may deliberately reuse a key across roles, but VX does not assume or require that coupling. Independent key sets make it possible to place policy authority, witnesses, and release signing in different HSM/KMS/security domains.

## Central synchronization

Use the authority-controlled sync command:

```bash
vx governance:sync /absolute/project/root \
  --url https://governance.example.com/vx/distribution.json \
  --bootstrap-trust-store /secure/vx/bootstrap-trust.json \
  --distribution-file /secure/vx/distribution.json \
  --state-file /secure/vx/state.json \
  --history-file /secure/vx/history.jsonl
```

The endpoint must use HTTPS, the default HTTPS port, no embedded credentials, no query string, and no redirects. DNS results are pinned into the TLS connection and non-public addresses are denied by default. An internal enterprise authority can be enabled explicitly with `--allow-private-network`.

For authenticated endpoints, pass only an environment variable name:

```bash
vx governance:sync ... --token-env VX_GOVERNANCE_TOKEN
```

The credential value is read from the environment and is never written to policy, state, history, evidence, or logs.

## Runtime environment

After synchronization, CI/runtime activates the distributed authority with absolute external paths:

```text
VX_ORGANIZATION_DISTRIBUTION_FILE=/secure/vx/distribution.json
VX_ORGANIZATION_BOOTSTRAP_TRUST_STORE_FILE=/secure/vx/bootstrap-trust.json
VX_ORGANIZATION_STATE_FILE=/secure/vx/state.json
VX_ORGANIZATION_HISTORY_FILE=/secure/vx/history.jsonl
VX_ORGANIZATION_POLICY_REQUIRED=1
```

`strict` and `locked-down` distributed policies require state and history. All enterprise files must resolve outside the project root.

## Anti-rollback state

`state.json` is the external commit marker. It pins organization, latest policy/trust epochs, bundle hash, policy/trust fingerprints, history sequence/head, and update timestamp.

Synchronization writes the distribution and history before writing state. If a process crashes between writes, the next load observes a mismatch and fails closed. A distribution newer than committed state is also rejected until synchronization completes through the authority-controlled path.

## Tamper-evident history

`history.jsonl` is an append-only logical history. Every accepted bundle creates one record containing the prior record hash and a new SHA-256 hash over the full record payload.

The state file pins the current sequence/head. Editing, deleting, reordering, or inserting history records causes verification failure unless the protected external committed state is also compromised.

Tamper-evident history is not a substitute for protected storage. Enterprise deployments should keep distribution/state/history under CI, host, vault, or policy-agent ownership that the application repository cannot modify.

## Transparency checkpoints

A transparency checkpoint binds the active organization, policy/trust epochs, bundle hash, trust-store fingerprint, and history sequence/head. It is independently signed by the witness set configured in the active trust store.

Create the first witness signature from an already verified distributed state:

```bash
vx governance:checkpoint:create . \
  --signer witness-a \
  --signing-key /secure/witness/a.pem \
  --out artifacts/vx-governance-checkpoint.json
```

Add witness co-signatures until the configured threshold is met:

```bash
vx governance:checkpoint:authorize artifacts/vx-governance-checkpoint.json \
  --signer witness-b \
  --signing-key /secure/witness/b.pem
```

Verify against the active externally managed trust store:

```bash
vx governance:checkpoint:verify artifacts/vx-governance-checkpoint.json \
  --trust-store /secure/vx/active-trust.json
```

Checkpoint signatures cover the same canonical checkpoint body and are deduplicated by witness identity. The checkpoint digest covers both the body and the final signature set.

## CI governance evidence

Generate evidence while running the governance CI gate:

```bash
vx governance:verify . \
  --checkpoint artifacts/vx-governance-checkpoint.json \
  --evidence-out artifacts/vx-governance-evidence.json
```

Evidence includes active policy/trust fingerprints, epochs, bundle hash, verified distribution chain, warning/check results, history anchor, and deterministic SHA-256 digest. When `--checkpoint` is supplied, the checkpoint is verified against the active distribution state before becoming part of the evidence digest.

Reverify distributed evidence against the original bootstrap trust root. A digest alone is not proof of the signed authority chain:

```bash
vx governance:evidence:verify artifacts/vx-governance-evidence.json \
  --bootstrap-trust-store /secure/vx/bootstrap-trust.json
```

## Governed release attestation

Phase 8 links release artifacts to governance rather than merely archiving governance evidence beside a build. A governed release attestation binds:

- verified governance evidence digest and policy/trust epochs;
- optional transparency checkpoint digest;
- one or more named release subject digests;
- an SPDX JSON or CycloneDX JSON SBOM digest;
- the VX release provenance digest;
- an independent threshold set of release-attestor signatures.

Create the first signature:

```bash
vx governance:release:attest \
  --evidence release/governance-evidence.json \
  --bootstrap-trust-store /secure/vx/bootstrap-trust.json \
  --checkpoint release/governance-checkpoint.json \
  --sbom release/sbom.spdx.json \
  --sbom-format spdx-json \
  --provenance release/provenance.json \
  --subject "source=vx-1.0.0-source.zip,npm=vx-1.0.0.tgz" \
  --signer release-a \
  --signing-key /secure/release/a.pem \
  --out release/governance-release-attestation.json
```

The CLI validates the declared SBOM format before hashing it and validates VX provenance v1 including its internal integrity field. Release subjects must be regular non-symlink files and are hashed from their bytes.

Add release co-signatures:

```bash
vx governance:release:authorize release/governance-release-attestation.json \
  --signer release-b \
  --signing-key /secure/release/b.pem
```

Verify the final statement with the active trust store and original evidence:

```bash
vx governance:release:verify release/governance-release-attestation.json \
  --trust-store /secure/vx/active-trust.json \
  --evidence release/governance-evidence.json \
  --bootstrap-trust-store /secure/vx/bootstrap-trust.json \
  --checkpoint release/governance-checkpoint.json
```

A release attestation cannot satisfy quorum with duplicate, unknown, or invalid signers. Mutating a subject, SBOM/provenance digest, governance evidence digest, checkpoint digest, organization, or epoch invalidates its signatures/digest.

The release commands are intentionally not unconditional build steps: private signing material belongs to HSM/KMS or a protected release authority. CI can run normal builds without enterprise signing secrets; organizations that enable governed releases place these commands in the protected release stage after artifacts, SBOM, provenance, and governance evidence exist.

## Authority publishing workflow

A typical distributed-authority sequence is:

1. Sign Organization Policy v1 with `vx governance:sign`.
2. Construct the next epoch bundle with that policy, candidate trust store, optional revocations, and exact previous bundle hash.
3. Sign the bundle with `vx governance:bundle:sign`.
4. Add independent authority co-signatures with `vx governance:bundle:authorize` until the **previous** trust state's threshold is met.
5. Append the fully authorized bundle to the central distribution document and publish it over the hardened HTTPS endpoint.
6. CI/hosts run `vx governance:sync`, which verifies the full chain from bootstrap before committing state/history.
7. Witness infrastructure signs a transparency checkpoint for the committed state.
8. CI emits governance evidence; the protected release stage binds evidence + checkpoint + SBOM + provenance + artifacts into a release attestation and satisfies the configured release threshold.

Private authority, witness, and release keys belong to HSM/KMS or equivalent release-security boundaries; they do not belong in VX project repositories.
