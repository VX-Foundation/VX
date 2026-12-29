# Compatibility Policy

VX uses semantic versioning for every public package. What that promises to a project is in [Stability](STABILITY.md); this page says how it is enforced.

From VX 1.0:

- **Patch** releases fix behavior without removing or changing public declarations.
- **Minor** releases may add packages, entrypoints, symbols, diagnostics, and optional capabilities.
- **Major** releases may remove entrypoints, change exported declarations, tighten required peer ranges, or intentionally change stable syntax/runtime behavior.

In VX 0.x a **minor** release (0.4 to 0.5) may also do what a major release does, and a **patch** release may not. Every such change is a changelog entry that starts with `**Breaking:**`, and is shown by `vx upgrade` before a project is changed; `pnpm version:check` keeps the list the command shows equal to those entries.

The promise covers stable packages. Internal and experimental packages are outside it (see [Package tiers](PACKAGE-TIERS.md)).

The `@vx-foundation/release` snapshot records each exported declaration from generated `.d.ts` files. A removed or changed declaration requires a major package bump; an additive declaration requires at least a minor bump. Stable and `next` releases must compare against the committed baseline. Canary builds may report compatibility advisories without blocking publication.

## Namespace migration

Before the first public npm release, VX moved its packages from the legacy `@vx/*` namespace to the VX Foundation-owned public `@vx-foundation/*` namespace. The legacy namespace was never a supported VX Foundation release channel. Consumers, templates, examples, and automation must use `@vx-foundation/*` exclusively.

Compiler diagnostics can become stricter in a minor release only when they close a security, correctness, or accessibility defect and a migration path is documented. Generated output is not a public API unless an entrypoint explicitly exposes it. Internal file paths, undocumented virtual modules, and `dist` layout details outside `exports` are not compatibility guarantees.
