# Content regions

A primitive can declare public projected content in its `#script` contract.

```vx
#script
  content default: optional
#end script
```

Generated widget metadata records each region's name, cardinality and whether it is required. The per-widget reference shows these regions.

Application syntax can place content inside a widget body and use named content syntax when the contract supports it. Content is different from an arbitrary property: it participates in the view/component model and has cardinality semantics.

## Native widget boundary

Canonical widget lowering is native-element based. Do not infer internal projected layout from the prototype `.vx` source. For example, a `Modal` canonical widget lowers to `<dialog>` according to the registry; its source's prototype backdrop/card tree is not automatically instantiated by direct native lowering.
