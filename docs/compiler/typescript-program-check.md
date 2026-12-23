# TypeScript Program checking

When `tsCheck: true`, the compiler creates a virtual TypeScript module from `#script` and `#meta`, then runs a real `ts.Program`/`TypeChecker`.

The virtual module maps VX primitives into TS declarations, for example `Bool → boolean`, `Any → any`, and `Void → void`, while declaration type text is otherwise preserved for TypeScript to interpret.

Imported `.vx` module contracts can be converted to virtual `.d.ts` files so TypeScript has a typed view of their public contracts.

## Important current boundaries

The default virtual-program compiler options use ES2022/ESNext with `strict: false` and `noImplicitAny: false`. When a project root is supplied, the checker loads the project's compiler options. VX also checks partition, reactive and component rules in its semantic passes.

The module-level result cache holds up to **64** entries. `clearTSProgramCache()` is available for tests and full rebuilds.

## Diagnostic locations and unused declarations

The checker reports syntactic and semantic errors that begin in a mapped region of the virtual entry module. This maps errors such as unknown names, missing imports and invalid property access back to VX source. Generated wrappers and imported declarations can affect inference, but only the entry's mapped regions supply diagnostic locations.

The checker skips unused-declaration diagnostics `TS6133`, `TS6192` and `TS6196` because declarations and imports in the script can also be consumed by the view.
