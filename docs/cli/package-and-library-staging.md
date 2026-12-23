# `vx package`

`vx package [root]` validates and stages a convention-based VX library for publication.

```bash
vx package
vx package ./packages/my-library --out .vx/staged-library
```

Option:

```text
-o, --out <directory>
```

The command delegates to `packageLibrary()` from `@vx-foundation/core/package`.

Diagnostics are printed with their code and precise source location. Staging fails when an error diagnostic exists or when the generated package manifest is unavailable.

On success VX reports the staging directory and every discovered public module mapping. The framework generates the export map and VX manifest; application/library authors should not maintain a second competing public-entry registry by hand.

`vx package` stages content. It does not upload it to a registry; publication is handled by `vx publish`.
