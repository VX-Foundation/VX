# Enterprise governance CLI overview

The current CLI contains 40 `governance:*` commands. They expose signed organization policy, central distribution, anti-rollback state, trust-root ceremonies, recovery, transparency proofs/logs, break-glass authorization, governed release attestation, and evidence verification.

These commands are intended for controlled organization/CI/release operations, not ordinary page development.

## Groups

```text
governance:audit / verify / sync / sign

governance:bundle:*
governance:checkpoint:*
governance:root-ceremony:*
governance:recovery:*
governance:recovery-state:*

governance:transparency-replica:*
governance:transparency-equivocation:*
governance:transparency-progression:*
governance:transparency-gossip:*
governance:transparency-log:*

governance:break-glass:*

governance:release:*
governance:evidence:verify

governance:ops:audit:verify
```

The exact 40 signatures/options are enumerated in [Command reference](command-reference.md).

For cryptographic and organizational semantics, also read the canonical organization/enterprise governance documents in `docs/ORGANIZATION-GOVERNANCE.md` and `docs/ENTERPRISE-GOVERNANCE-*.md`.
