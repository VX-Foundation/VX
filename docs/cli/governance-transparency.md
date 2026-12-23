# Governance transparency commands

The CLI exposes both replica/witness checks and an append-only Merkle transparency log.

## Replica and split-view verification

```text
governance:transparency-replica:receipt <checkpoint>
governance:transparency-replica:verify <checkpoint>
governance:transparency-equivocation:prove <left> <right>
governance:transparency-equivocation:verify <file>
governance:transparency-progression:verify <first> <second> <consistency>
governance:transparency-gossip:verify <left> <right>
```

These commands verify signatures, replica quorum/federation, append-only progression, consistency proofs, and conflicting/split-view observations according to the governance library.

## Append-only transparency log

```text
governance:transparency-log:append
governance:transparency-log:checkpoint
governance:transparency-log:authorize <file>
governance:transparency-log:verify <file>
governance:transparency-log:inclusion
governance:transparency-log:inclusion:verify <file>
governance:transparency-log:consistency
governance:transparency-log:consistency:verify <file>
```

The append command publishes the semantic digest of one supported governance artifact kind into the organization JSONL transparency log. Checkpoint commands bind a Merkle root to witness signatures. Inclusion and consistency commands create/verify Merkle proofs, including historical tree sizes where supplied.

Exact flags are in [Command reference](command-reference.md).
