# Reactive and dynamic Visual values

Visual can reference reactive values declared in the component script.

```vx
#script
  state width = 320
#end script

#view
  View @panel {}

  @panel {
    width: width
  }
#end view
```

The compiler examines each Visual expression. If it references a node in the component reactive graph, the resolved property mode is `dynamic` rather than `static`.

## Client lowering

For a dynamic property, generated client code creates a reactive effect and calls `setVisualProperty(element, property, value)` whenever the expression changes. The effect is disposed with the component ownership graph.

## SSR lowering

Server code evaluates the current dynamic expression and places the resolved CSS target/value in the rendered element's inline style map. This gives SSR output the current visual state without waiting for hydration.

## Static CSS remains static

Dynamic properties are excluded from the compiler-emitted static role declaration for that node. Static and dynamic properties can coexist in one role.

## Current condition restriction

A property inside a `when` state cannot be reactive. The compiler emits `VX_VISUAL_DYNAMIC_STATE_PROPERTY` and recommends moving the reactive choice to a base role property or representing state through a semantic widget state.

This is a current framework boundary, not a documentation recommendation.
