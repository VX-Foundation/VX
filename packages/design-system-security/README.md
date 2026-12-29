# @vx-foundation/design-system-security

> **Stability: experimental.** Published for evaluation. Its API can change or be removed in any release. See the [stability policy](https://github.com/VX-Foundation/vx/blob/main/docs/STABILITY.md).

Supply-chain security for declarative VX design systems. It binds the exact source bytes to the exact normalized Design System IR revision, supports detached Ed25519 attestations, exact lockfiles, and fail-closed organization policy.

Documentation: https://vx.veellv.tech/packages/design-system-security

## Trust model

A design-system file is accepted only after its provider output is validated as Design System IR. When `designSystemSecurity` is configured, VX can additionally require an exact `vx.design.lock.json` entry and Ed25519 attestation from an allowed public trust root.

The lock binds the project-relative source path, configured provider format, provider implementation identity and pipeline version, design-system name/version, SHA-512 source integrity, and SHA-256 semantic revision. Import-cache hits never skip those checks.

Executable design-system plugins use the separate Plugin Security Foundation. A design-system lockfile never grants executable plugin trust. Conversely, plugin authorization never grants design-system trust: a plugin publication is re-materialized as a deterministic supply-chain source whose plugin provenance, IR and mappings must satisfy the design-system lock/signature/approval policy independently.

VX classifies every active source as `inline`, `file`, `remote`, or `plugin`. `strict` organization policy excludes `inline`; `locked-down` also excludes `remote`. Inline visual configuration cannot satisfy lock/signature requirements.

## Controlled remote acquisition

Remote design-system acquisition remains disabled unless `designSystemSecurity.remote.enabled` is explicitly enabled with an exact host allowlist. Remote responses still pass through the same lockfile, source-integrity, semantic-revision, signature, and trust-root checks as local sources.

## Trusted lock minting

Creating a lock is a trust-establishment operation, not an ordinary cached load. `vx design:lock` bypasses normalized import caches and remote response caches, verifies the complete candidate lock in memory, and only then commits it through a same-directory fsync + atomic rename. `frozenLockfile` is enforced before minting starts. `design:verify`/`design:audit` use fresh deterministic imports and reject cache divergence. See `docs/security/design-system-trusted-lock-minting-p02.md`.
## Managed signing

Enterprise attestation signing can use the governance `GovernanceSigningProvider` contract instead of a private-key file. `managedSigningRequired` can be required by project or central organization policy and is forced by `strict`/`locked-down`. Provider responses are not trusted on success alone: the resulting Design System Attestation is still verified locally against the public trust root selected by policy. Vendor SDKs and credentials remain outside this package and outside the VX governance TCB.

The baseline local-key signing API remains for development/compatibility, but it is rejected whenever managed signing is required. See `docs/security/design-system-managed-signing-token-contract-p1.md`.


## Runtime asset integrity

Asset `integrity` metadata is enforced against the exact project/package bytes through the verified file-descriptor boundary. `requireAssetIntegrity` makes SRI mandatory for every declared asset and is forced by enterprise `strict`/`locked-down` profiles. Package assets must resolve inside their installed package root. See `docs/security/design-system-runtime-integrity-p2.md`.

## Resource-safe visual delivery

Design-system assets used by visual roles require SRI regardless of whether the broader profile requires integrity for every declared asset. The compiler accepts `asset.<name>` only for explicitly supported resource properties and never emits raw source paths. VX revalidates the pinned bytes when the dev server serves the content-addressed asset and again when the production asset pipeline materializes it.
