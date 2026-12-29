# Installation and invocation

The published command is provided by `@vx-foundation/core` through the binary name `vx`.

```json
{
  "bin": {
    "vx": "./bin/vx.js"
  }
}
```

The package is ESM-only and currently declares this Node.js engine range:

```text
>=22.11.0 <23 || >=24.11.0 <25
```

## Project-local installation

The command comes with `@vx-foundation/core`, the one framework package a project lists; there is no separate command package to install. Invoke the `vx` binary with the package manager used by the project or through scripts in `package.json`.

Examples:

```bash
npm exec vx -- --help
pnpm exec vx --help
yarn vx --help
bunx vx --help
```

A generated project normally exposes scripts such as `dev`, `build`, `preview`, `check`, `lint`, `test`, `doctor`, and `verify`, so direct binary invocation is not required for every workflow.

## Source checkout boundary

`packages/core/bin/vx.js` loads `packages/core/dist/cli/cli.js`. A source checkout therefore needs the CLI package built before that binary can run. Published packages are expected to include `dist` because it is listed in the package `files` field.

This source-build boundary is separate from the package manager selected for applications created by VX.
