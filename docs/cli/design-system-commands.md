# Design System CLI commands

The CLI exposes six Design System commands:

```text
design:validate <file>
design:inspect <file>
design:diff <previous> <next>
design:lock [root]
design:verify [root]
design:audit [root]
```

## Declarative document commands

`design:validate`, `design:inspect`, and `design:diff` accept regular `.json` files only. Executable configuration is intentionally not loaded by these file commands. The input limit is currently 2 MiB.

`design:validate` prints all validation diagnostics and fails when any error is present.

`design:inspect` parses/resolves the IR and reports identity, schema version, token/alias/theme/variant/component/asset/role counts, and resolved-token count.

`design:diff` reports semantic changes and marks breaking changes.

## Supply-chain commands

`design:lock` loads the configured governed source with cache mode `bypass`, builds an attestation/revision, optionally signs it, verifies the lock candidate, and writes the design-system lockfile.

Options:

```text
--out <file>
--signing-key <file>
--signer <identity>
```

Local key signing requires key and signer together. Enterprise policy may forbid local-key signing. A frozen design-system lockfile blocks `design:lock` mutation.

`design:verify` forces verification-mode acquisition/cache behavior and requires a lockfile in the effective verification policy.

`design:audit` verifies the supply chain and prints non-secret provider, lock, signature, revision, remote-cache, policy, and warning state.

See the Design Systems manual for provider, Plugin API, cache, provenance, lock, signing, and trust semantics.
