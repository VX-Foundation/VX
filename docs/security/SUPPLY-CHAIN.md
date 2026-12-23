# Supply-chain policy

- The package manager version is exact and repository-owned.
- Frozen lockfiles are mandatory in CI and releases.
- Dependency install scripts are denied except for explicitly reviewed packages.
- Git, arbitrary URL, local filesystem, and unverified archive dependency specifications are rejected.
- Dependency review blocks high-severity vulnerabilities and prohibited licenses.
- Publication requires integrity manifests, provenance, API compatibility checks, and a clean source tree.
- Plugins may require detached Ed25519 signatures bound to SHA-512 source integrity.
- Release credentials are available only to the protected release environment and are never exposed to pull requests.

## GitHub Actions are part of the trusted supply chain

VX treats workflow actions as executable dependencies, not as harmless CI configuration. Every external `uses:` reference under `.github/workflows` must therefore use a full 40-character commit SHA that is present in the reviewed VX allowlist. Mutable major tags such as `@v6`, release branches such as `@main`, and shortened SHAs are rejected by `pnpm security:actions`.

The human-readable version comment beside a SHA is informational only. The commit SHA is the authority. Updating an action requires reviewing the upstream release/commit, changing the allowlist and workflows together, and running the security gate.

Release privileges are least-privilege scoped. Validation receives read-only repository/check/action permissions. `contents: write`, npm trusted-publishing OIDC (`id-token: write`) and attestations are granted only to the protected `publish` job and are not workflow-global permissions.

## Release evidence integrity

Stable evidence is not a reusable boolean or a generic “passed” file. Browser and installed evidence used by release must be bound to the exact source revision, GitHub workflow run and attempt, source repository, and the governing matrix. The evidence payload is SHA-256 digested; changing a cell or reusing evidence from another run, repository, attempt, source revision, or matrix is rejected fail-closed.

The release workflow does not use `VX_OPTIONAL_LIBRARIES_INSTALLED_MATRIX_VERIFIED` or `VX_OPTIONAL_LIBRARIES_BROWSER_E2E_VERIFIED`. Material JSON artifacts are the authority.
