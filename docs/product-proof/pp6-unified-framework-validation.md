# Product Proof — PP-6 Unified Framework Validation

PP-6 is the single authority for answering the development question: **does this VX revision work as a product?**

It does not infer completion from unit-test counts or `quality/*.json` status fields. It requires the material Product Proof chain:

- PP-3 real `create-vx` generation for Pure VX, React, Vue and Svelte;
- PP-5 current-revision npm tarballs installed into four clean generated consumers plus 12/12 production browser cells.

## During development

See the current state without claiming success:

```bash
pnpm product-proof:status
```

Run the complete fail-closed proof:

```bash
pnpm validate:framework
```

The full command builds the current workspace, executes the real `create-vx`, installs Chromium/Firefox/WebKit, packs the current packages, installs them with npm in clean generated consumers, executes their lifecycle/build/preview, runs the PP-5 browser matrix, and finally unifies the evidence.

A successful run emits:

```text
artifacts/product-proof/framework-validation.json
```

Read the successful evidence later with:

```bash
pnpm product-proof:report
```

## Local and CI evidence

On GitHub Actions, PP-6 aggregates PP-3 evidence from the clean-room job and PP-5 evidence from the real-browser job. All material evidence must share source revision, workflow run, workflow attempt and repository.

For local development, `validate:framework` creates one local validation context and passes the same binding through every Product Proof phase. No phase can be borrowed from an older run.

A missing artifact, browser failure, broken generated project, registry fallback, failed npm consumer build, or split evidence context results in failure and no unified PASS report.
