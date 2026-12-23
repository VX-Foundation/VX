# Compilation pipeline overview

`analyze()` currently performs the following ordered work:

1. Locate `#script`, `#meta`, and `#view` in the `ProgramNode`.
2. Build the reactive graph.
3. Build target-neutral data/action/effect/store IR.
4. Validate fragment-cache semantics.
5. Validate script semantics and mutation/ownership rules.
6. Validate schemas/forms.
7. Check view types and expression scope.
8. Validate Visual role invariants.
9. Validate source-provable accessibility rules.
10. Resolve Visual intent into `VisualProgramIR`.
11. Validate component/module contracts when a binding context is available.
12. Validate client/server partitioning and security.
13. Optionally run a real TypeScript `Program` over virtualized script/meta source.

`lower()` runs only after analysis is expected to have succeeded. It generates client DOM code, server code, and view source-map entries. `compileComponentProject()` orchestrates resolution → analysis → lowering for each module in dependency order and skips emission for modules with errors.
