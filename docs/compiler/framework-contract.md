# Compiler framework contract

The current implementation contract is intentionally narrower than “compile arbitrary JavaScript templates”.

- Parsing is owned by `@vx-foundation/language`; the compiler consumes the AST.
- `analyze()` performs VX-specific semantics even when TypeScript checking is disabled.
- Full TypeScript program checking is optional on direct analyze calls and enabled by project compilation/tooling paths that request it.
- TypeScript checking uses non-strict virtual defaults and reports diagnostics in source-mapped regions of the entry. It skips unused declarations that may be consumed by the view.
- Component graph modules resolve to safe `.vx` sources/public VX package exports; arbitrary JS/TS files are not component project nodes.
- Local `.vx` classification is component/headless/visual; `interop` is supplied by interoperability infrastructure.
- Project resolver defaults are 512 modules, depth 64, and 1 MiB source per module.
- `lower()` cannot guess unresolved custom components; use `compileComponentProject()`.
- Client and server code are both emitted from the same analyzed source/IR.
- Server/client partition validation blocks known secret/host leakage but does not replace request-time authorization.
- Visual CSS, metadata resolvers, render dependency metadata, and view source maps are compiler outputs; final bundling/deployment belongs to later layers.
