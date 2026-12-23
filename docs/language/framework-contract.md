# `.vx` language framework contract

This chapter records the current implementation boundaries that documentation and tooling must not silently broaden.

- Top-level blocks are exactly `#script`, `#meta`, and `#view`.
- `#data`, `#state`, `#logic`, and `#style` are superseded.
- Current scanner identifiers are ASCII-oriented (`[A-Za-z_]` start, `[A-Za-z0-9_.]` continuation), not arbitrary Unicode identifiers.
- The parser preserves most expressions as source text plus spans; deeper JavaScript/TypeScript semantics belong to compiler passes.
- `reaction` is superseded by `effect`.
- Lifecycle directive names are `mount`, `update`, and `unmount`.
- Store lifetimes are `component`, `tree`, `route`, `session`, `application`, `request`, and `manual`.
- Component module graph imports are safe static `.vx` modules/package exports; arbitrary local JS/TS files are not component graph nodes.
- Module classification from `.vx` source is component/headless/visual; `interop` is a shared IR kind used by interoperability infrastructure.
- `#meta` is typed by the compiler when TypeScript checking is enabled and is independent from visible page headings.
- Visual styling belongs inside `#view` or imported Visual modules; no current `#style` block exists.
- Language validity is necessary but not sufficient: component contracts, partition rules, accessibility, Visual rules, and types are compiler-stage validation.
