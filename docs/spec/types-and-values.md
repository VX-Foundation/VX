# Types and Values

VX preserves explicit type expressions and combines language-specific component/type rules with an optional real TypeScript Program pass.

Common framework contract types include `Bool`, `Int`, `Float`, `String`, `Void`, `Any`, `Optional<T>`, `List<T>`, schema names, and event/component contract types. The lightweight component checker supports exact types, `Int → Float`, optional/list compatibility, and component generic inference; deeper checks are delegated to the TypeScript pass where enabled.

`prop`, `const`, `derive`, query results, and other read-only surfaces cannot be mutated as arbitrary local state. `state` mutation is validated against legal mutation boundaries. Server-transported values must satisfy the compiler/runtime serialization contract.

The current virtual TypeScript pass maps `Bool`, `Any`, and `Void` to TypeScript primitives and otherwise preserves type text for the TypeScript compiler to interpret.
