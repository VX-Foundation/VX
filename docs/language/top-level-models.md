# Top-level model declarations

A top-level model is a compact named field shape parsed outside `#script`, `#meta`, and `#view`.

```vx
model Product {
  id: Int
  name: String
  inStock: Bool
}
```

Each field uses `name: TypeExpression`. The language parser stores the type text; deeper type semantics are handled by compiler/tooling layers.

Top-level models are distinct from the component `model` declaration inside `#script`. A script model represents a bidirectional component value with an emitted output, while a top-level model is a `ModelDeclaration` shape in the AST.

```vx
#script
  model value: String = "" emits change
#end script
```

Do not treat these two forms as aliases: they produce different AST nodes and serve different contracts.
