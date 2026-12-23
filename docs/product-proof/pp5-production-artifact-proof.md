# Product Proof — PP-5 Production Artifact Proof

PP-5 proves the packages that are actually packable from the current VX source revision, outside workspace resolution.

The harness builds on the real `create-vx` flow and produces four consumer projects: Pure VX, React, Vue and Svelte. Every public VX workspace package is packed to a `.tgz`, the generated project's direct VX dependencies are rewritten to those local tarballs, and npm performs the consumer installation. During installation every public VX tarball is also materialized locally so transitive `@vx-foundation/*` ranges cannot fall back to the public npm registry. The generated consumer manifest is restored after installation.

PP-5 rejects packed manifests containing `workspace:*`, any `@vx-foundation/*` resolution from `registry.npmjs.org`, package identity/version mismatch, missing installed tarballs, generated applications that directly assemble React/React DOM/Vue/Svelte/Vite framework plugins, and failures in `doctor`, `check`, `lint`, `test`, `build` or production preview.

After build/preview proof, the four tarball-installed applications are opened in Chromium, Firefox and WebKit. All **12 browser cells** must render non-empty styled output without console errors, uncaught page errors, failed requests, HTTP errors or horizontal overflow.

Material evidence is split into `pp5-production-artifact-evidence.json` and `pp5-browser-evidence.json`; the final verifier requires both artifacts to come from the same source revision, repository, workflow run and attempt, and verifies content digests. The CI artifact also preserves the `.tgz` files and consumer `package-lock.json` files for forensic inspection.

Run after the workspace is installed and built:

```bash
pnpm product-proof:pp5
```

PP-5 does not claim success merely because its source contract exists. In source archives without `node_modules`, built `dist` artifacts and browser binaries, only the structural gate can be executed; the material state remains awaiting installed CI execution.
