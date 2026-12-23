# `vx.lock`

Dependency mutations synchronize the VX package lock after package-manager installation.

The lock is generated from the installed package tree rather than being a replacement for npm/pnpm/Yarn/Bun resolution lockfiles.

For each declared dependency, VX resolves the installed package under `node_modules`, reads its manifest, and records information including:

```text
name
version
resolved relative real path
dependencies
sha512 directory integrity
```

The directory-integrity calculation hashes sorted relative file paths and file contents, skips nested `node_modules` and `.git`, ignores symbolic links, and refuses a package tree that exceeds 20,000 files during this calculation.

The package-manager lockfile and `vx.lock` therefore serve different purposes:

```text
package-manager lock
  → dependency resolution/install graph

vx.lock
  → VX-observed installed package identity/integrity metadata
```

`vx doctor` validates `vx.lock` when it exists.
