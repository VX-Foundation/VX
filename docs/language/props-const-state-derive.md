# Props, const, state, and derive

These four declarations form the basic local data model.

```vx
#script
  prop label: String = "Count"
  const step: Int = 1
  state count: Int = 0
  derive doubled: Int = count * 2
#end script
```

## `prop`

A prop is parent-owned component input. A prop without a default is required unless its type is `Optional<...>` according to the component contract extractor.

## `const`

A const is immutable and non-reactive. The semantic analyzer rejects reactive dependencies that would make a `const` depend on mutable/reactive declarations.

## `state`

State is mutable reactive data. The compiler's script semantics enforce authorized mutation boundaries instead of treating every assignment as legal.

## `derive`

A derive is reactive, read-only computed state. Its dependencies are inferred and represented in the reactive graph. Cycles are diagnosed, and derive purity checks reject unsupported side-effecting forms.

Client codegen lowers state/derive to runtime `state()` and `derive()` primitives. Server codegen evaluates request-local values rather than keeping a browser-style reactive graph alive after SSR.
