# Component generics and models

Components can expose a generic contract and bidirectional model values.

```vx
#script
  generic Item
  prop item: Item
  model value: String = "" emits change
#end script
```

A generic may include a type constraint:

```vx
#script
  generic Item: BaseItem
#end script
```

The component contract checker infers generic bindings from call arguments and named props where it can infer a concrete expression type. Conflicting inferences or values that fail the generic constraint are diagnostics.

A script `model` is not a top-level data-model declaration. It produces both a prop-like model contract and an output with the declared `emits` name. The output payload type is the model type.
