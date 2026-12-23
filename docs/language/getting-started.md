# Getting started with `.vx`

A `.vx` file keeps the public component contract, behavior, document metadata, view tree, and native Visual styling close enough for the compiler to analyze them together.

## Minimal component

```vx
#script
  prop name: String = "VX"
  state count: Int = 0

  action increment() {
    count++
  }
#end script

#view
  View @card {
    Title("Hello " + name)
    Text("Count: " + count)
    Button("Increment") {
      click => increment()
    }
  }

  @card {
    flow: vertical
    gap: md
    inset: lg
  }
#end view
```

The parser records expressions as original source text plus source spans. The compiler then builds the reactive graph, validates semantic boundaries, optionally invokes the TypeScript Compiler API, resolves Visual intent, and lowers the result to client and server modules.

## Page metadata

Pages and layouts can additionally declare:

```vx
#meta
  title: "Products"
  description: "Browse the product catalog."
  index: true
#end meta
```

`#meta` does not replace the visible `Title(...)` widget. It controls document metadata such as `<title>` and the search/social metadata pipeline.

## What is not current syntax

The current top-level block model is deliberately small. `#data`, `#state`, `#logic`, and `#style` are superseded syntax and produce parser diagnostics. Behavior belongs in `#script`; Visual roles live inside `#view`.
