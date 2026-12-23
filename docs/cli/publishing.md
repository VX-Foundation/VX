# `vx publish`

`vx publish [root]` is the registry publication workflow for a VX package.

```bash
vx publish
vx publish --tag next
vx publish --tag latest --execute
```

## Options

```text
--tag <tag>             latest | next | canary, default latest
--access <access>       public | restricted, default public
--execute               perform publication
--otp <otp>             registry OTP
--signing-key <file>    Ed25519 private key
--signer <identity>     stable signer identity
```

## Safe default

Without `--execute`, VX invokes the detected package manager's publish command with `--dry-run`. Actual registry publication is therefore opt-in.

## Publication pipeline

```text
package policy validation
       ↓
packageLibrary()
       ↓
vx.provenance.json
       ↓
vx.publication.json
       ↓
publication manifest verification
       ↓
optional vx.signature.json
       ↓
package-manager publish --dry-run / execute
```

The provenance revision uses `GITHUB_SHA`, then `CI_COMMIT_SHA`, then `local`.

Package signing requires both `--signing-key` and `--signer`. The key must be a regular non-symlink file and at most 64 KiB. Registry OTP input must contain 6 to 8 digits.

The `latest` tag is treated as stable by the package policy validator in this command.
