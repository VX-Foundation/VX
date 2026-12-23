# Governance trust roots and checkpoints

The CLI exposes witness checkpoints and offline root-rotation ceremonies.

## Transparency checkpoints

```text
governance:checkpoint:create [root]
governance:checkpoint:authorize <file>
governance:checkpoint:verify <file>
```

Creation/authorization use Ed25519 signing-key and signer identity options. Verification uses an active trust store containing transparency witnesses.

## Root-rotation ceremony

```text
governance:root-ceremony:create <candidateTrustStore>
governance:root-ceremony:authorize <file>
governance:root-ceremony:verify <file>
```

Creation binds organization, policy epoch, previous/candidate trust epochs, ceremony ID, signer, key, and output. The command description requires `to-trust-epoch` to represent the next candidate epoch; deeper quorum/federation validation is implemented by the governance package invoked by the command.

These operations are offline trust/governance procedures. Treat signing keys and trust-store inputs as security-critical material and follow the enterprise governance ceremony documentation rather than ad-hoc local workflows.
