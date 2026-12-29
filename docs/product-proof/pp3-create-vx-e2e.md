# Product Proof — PP-3 create-vx End-to-End Generation Proof

PP-3 executes the **real built `create-vx` binary** four times in a clean generated-project area:

- Pure VX
- React integration
- Vue integration
- Svelte integration

All runs use the `starter` template and select npm as the package manager.

The harness validates the files that `create-vx` actually writes. It rejects `workspace:*` references, unresolved template tokens, missing lifecycle scripts, external-framework source leakage, and direct application dependencies on React, React DOM, Vue, Svelte, or framework Vite plugins. React/Vue/Svelte projects may contain only the corresponding official `@vx-foundation/*` integration package.

Every generated file is recorded with a SHA-256 digest in `artifacts/product-proof/pp3-create-vx-evidence.json`. The artifact is bound to the source revision/workflow when executed in CI and has its own content digest.

## Run locally

After installing the workspace dependencies:

```bash
pnpm product-proof:pp3
```

This builds `@vx-foundation/core` and `@vx-foundation/create-vx`, executes `packages/create-vx/bin/create-vx.js`, generates the four projects, validates them, and verifies the evidence artifact.

## Important boundary

PP-3 deliberately does **not** run `npm install` against the registry. Doing so would install the previously published VX release and could falsely prove old code instead of the source revision being developed.

The later Production Artifact Proof phase packs the current VX packages into tarballs and installs those exact artifacts into clean generated projects before running build/browser validation.
