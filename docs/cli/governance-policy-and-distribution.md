# Governance policy and distribution commands

## Audit and verification

```text
governance:audit [root]
governance:verify [root]
```

`governance:audit` inspects the active signed organization policy without activating plugins. `governance:verify` is the organization-governed CI verification gate and can bind evidence, checkpoints, inclusion proofs, and break-glass authorization.

`governance:verify` options currently include:

```text
--evidence-out <file>
--checkpoint <file>
--log-checkpoint <file>
--inclusion-proof <file>
--break-glass <file>
```

## Central synchronization

`governance:sync [root]` synchronizes the centrally distributed policy chain and commits anti-rollback state/history only after verification.

Options include the HTTPS authority URL, externally pinned bootstrap trust store, distribution cache, anti-rollback state, tamper-evident history, bearer-token environment-variable name, and an explicit `--allow-private-network` switch.

Secrets are referenced through an environment-variable name (`--token-env`), rather than being required as a literal token argument.

## Signing

`governance:sign <file>` signs an organization policy with Ed25519 using `--signing-key`, `--signer`, and optional `--out`.

Enterprise bundle co-signing uses `governance:bundle:sign` and `governance:bundle:authorize`.
