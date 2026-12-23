# VX Organization Governance

VX 1.0 organization governance is an enforcement layer above project-local plugin and design-system configuration.

## Trust boundary

A `strict` or `locked-down` organization policy is accepted only when both the signed policy and its public trust store are supplied by external CI/environment authority:

- `VX_ORGANIZATION_POLICY_FILE`
- `VX_ORGANIZATION_TRUST_STORE_FILE`
- `VX_ORGANIZATION_POLICY_REQUIRED=1`

A project-local policy is intentionally limited to the `baseline` profile. Committing a policy and its trust store into the same repository is not treated as enterprise trust because a repository author could replace both.

## Signed policy

The organization policy is strict JSON with duplicate-key rejection and an Ed25519 signature. The trust store contains public SPKI/PEM keys and an explicit signer allowlist. Private keys never belong in the VX project.

Profiles are cumulative security floors:

- `baseline` — organization ceilings and deny rules without mandatory enterprise hardening.
- `strict` — plugin signatures/integrity pins, design-system frozen lock/signatures, sandbox-only plugin execution (no local/workspace/trusted in-process execution), and no private-network design acquisition.
- `locked-down` — strict plus no remote design-system acquisition and approval required for every plugin.

## Policy vs approval vs trust

VX deliberately keeps three independent concepts:

1. **Trust root** proves who signed the organization policy.
2. **Policy** defines the maximum permissions and sources allowed.
3. **Approval** authorizes an exact plugin/design-system identity, version and optionally integrity/revision.

A valid signature never implies approval.

## Project configuration cannot relax organization policy

Organization rules are intersected with project allowlists and unioned with project denylists. Boolean security requirements are monotonic: project config can make them stricter, never weaker.

The organization layer can govern:

- plugin identities, capabilities, permissions and signers;
- local/workspace/trusted execution;
- exact integrity pins and approvals;
- design-system identities, formats, signers and lock requirements;
- remote host allow/deny lists, private-network policy, size/time ceilings and offline mode;
- CI requirements and warning policy.

## CI commands

```bash
vx governance:audit
vx governance:verify
```

`governance:audit` verifies the signed policy and reports its non-secret governance state without activating plugins. `governance:verify` is the CI gate and executes only the verification work required by the signed policy.

Policies can be signed with:

```bash
vx governance:sign organization-policy.json \
  --signing-key /secure/org-policy-private.pem \
  --signer organization-security
```

The private key is read only for signing and is never embedded into the policy.

## Artifact trust roots

An external organization policy does not trust a plugin or design-system signer by name alone. The externally supplied trust store can pin separate public-key sets for executable plugins and design-system attestations:

```json
{
  "pluginPublicKeys": {
    "company-plugin-release": "-----BEGIN PUBLIC KEY-----\n...\n-----END PUBLIC KEY-----"
  },
  "designSystemPublicKeys": {
    "company-design-release": "-----BEGIN PUBLIC KEY-----\n...\n-----END PUBLIC KEY-----"
  }
}
```

When the signed organization policy declares `plugins.allowedSigners` or `designSystems.allowedSigners`, every listed signer must have a matching externally pinned artifact trust root. In `strict` and `locked-down` profiles, project-local artifact keys are not inherited: absent central signer roots mean no artifact signer is trusted. This prevents a repository from reusing an approved signer identifier with a replacement project-controlled public key.


## External authority location

`strict` and `locked-down` governance only treat policy/trust files as enterprise authority when they are injected through `VX_ORGANIZATION_POLICY_FILE` and `VX_ORGANIZATION_TRUST_STORE_FILE` using absolute paths whose resolved files live outside the application project root. Relative environment paths and project-contained files are rejected for these profiles. This prevents a repository from classifying its own replaceable policy files as externally enforced merely by setting environment variables in a project script.

## Phase 7 enterprise distribution

For centrally distributed policy, trust-root rotation, revocation, anti-rollback policy/trust epochs, tamper-evident history, and CI/release evidence bundles, see `docs/ENTERPRISE-GOVERNANCE-DISTRIBUTION.md`.

Distributed enterprise mode uses these external environment paths:

- `VX_ORGANIZATION_DISTRIBUTION_FILE`
- `VX_ORGANIZATION_BOOTSTRAP_TRUST_STORE_FILE`
- `VX_ORGANIZATION_STATE_FILE`
- `VX_ORGANIZATION_HISTORY_FILE`
- `VX_ORGANIZATION_POLICY_REQUIRED=1`

Phase 6 direct `VX_ORGANIZATION_POLICY_FILE` + `VX_ORGANIZATION_TRUST_STORE_FILE` remains supported. The two authority modes are mutually exclusive so a project cannot ambiguously select which trust chain governs a build.

## Phase 10 recovery and replicated transparency

Phase 10 adds independently provisioned recovery authority, replicated transparency-service quorum, signed replica receipts, checkpoint progression verification, equivocation proofs, and verified remote/HSM/KMS signing. Recovery is not a generic bypass: it authorizes an exact trust transition from the last known good state and the resulting bundle must satisfy the candidate authority quorum. See `docs/ENTERPRISE-GOVERNANCE-RECOVERY.md` for the deployment and CLI contract.
