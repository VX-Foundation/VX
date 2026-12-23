# Getting started with the VX CLI

For an application, the shortest supported workflow is:

```bash
vx new my-app --template starter
cd my-app
npm install
npm run verify
npm run dev
```

Use the package manager selected during scaffolding instead of npm when appropriate. The CLI can scaffold for npm, pnpm, Yarn, or Bun.

## Core development loop

```text
vx new / vx init
       ↓
vx doctor
       ↓
vx check
       ↓
vx dev
       ↓
vx build
       ↓
vx preview
```

`vx doctor` diagnoses the local project, `vx check` runs compiler-backed diagnostics on `.vx` files, `vx dev` delegates to `@vx-foundation/core`, and `vx build` creates deployment targets through the bundler/adapters.

## Library workflow

```bash
vx new my-components --template library
cd my-components
npm install
npm run verify
vx package
vx publish
```

`vx package` stages a framework-generated library package. `vx publish` performs policy/provenance checks and defaults to the registry's dry-run path. Use `--execute` only when an actual publication is intended.

## Help and version

The CLI enables CAC help/version support through `cli.help()` and `cli.version(pkg.version)`. Use:

```bash
vx --help
vx --version
```

For exact command signatures and options, see [Command reference](command-reference.md).
