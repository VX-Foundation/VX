# View type and scope checking

The view analyzer validates identifier scope, native widget properties/events, imported component contracts, content regions, output bindings, call arguments, and selected expression types before lowering.

For imported components, the compiler builds a type environment from local declarations and named headless imports. It performs conservative expression type inference for strings/numbers/booleans/arrays/conditionals/simple operators and applies component generic inference.

The checker intentionally does not guess an error when the lightweight expression inference returns `Unknown`; full TypeScript checking may provide additional diagnostics when `tsCheck` is enabled.

Native Widgets use the generated canonical registry. Their contract name/property/event surfaces are compiler-owned, while the current native-widget checker is not identical to the full imported-component structural type engine for every default/required case; that distinction is documented under `/widgets`.
