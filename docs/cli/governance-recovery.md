# Governance disaster recovery commands

VX exposes ceremony-level recovery and a persistent recovery-state machine.

## Recovery ceremony

```text
governance:recovery:create <candidateTrustStore>
governance:recovery:authorize <file>
governance:recovery:verify <file>
```

Creation can bind the previous accepted policy bundle, last known-good checkpoint, organization, policy/trust epochs, recovery ID, reason, incident/change ticket, recovery signer, and output.

The CLI accepts these recovery reasons:

```text
authority-loss
authority-compromise
regional-disaster
control-plane-loss
```

## Persistent recovery state

```text
governance:recovery-state:create <ceremony>
governance:recovery-state:transition <file>
governance:recovery-state:verify <file>
```

Transition accepts a status (`applying`, `committed`, or `aborted`), recovered bundle digest when required, optional checkpoint digest, reason, and optional output path. The command description explicitly uses atomic compare-and-swap persistence for state transitions.

See `docs/ENTERPRISE-GOVERNANCE-RECOVERY.md` for the full operational ceremony.
