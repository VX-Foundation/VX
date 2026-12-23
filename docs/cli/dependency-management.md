# Dependency management

VX exposes registry-only dependency mutation commands:

```bash
vx add <package>
vx remove <package>
vx update [package]
```

The command surface gives all three these options:

```text
-D, --dev
--peer
--optional
--no-install
```

## Registry-only specifications

The package system rejects `http:`, `https:`, `git+`, `file:`, `link:`, and `workspace:` package specifications. Mutations accept registry package names/selectors only.

`vx add` defaults to `dependencies`; exactly one of `--dev`, `--peer`, or `--optional` may select another dependency kind.

`vx remove` removes the named package from every dependency kind in which it is declared.

`vx update <package>` updates the dependency kind where that package is already declared. `vx update` with no package updates only declared packages named `vx` or starting with `@vx-foundation/`, targeting `latest`.

## Current option asymmetry

Because the same option helper is attached to all three commands, `remove` and `update` advertise `--dev`, `--peer`, and `--optional`. Their current handlers do not use those selection flags; only `add` uses them to choose a dependency kind.

## Transaction and install

The command snapshots `package.json`, applies the mutation, runs the detected package manager's `install` unless disabled, then regenerates `vx.lock` from installed packages. If the operation throws, `package.json` is restored to its previous contents.

`--no-install` skips the package-manager install step, but lock synchronization still expects the relevant remaining/added dependencies to exist under `node_modules`. In particular, adding a package that is not already installed can therefore fail during lock synchronization and roll back `package.json`.
