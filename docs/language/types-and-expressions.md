# Types and expressions

VX declarations preserve explicit type text such as `String`, `Int`, `Float`, `Bool`, `Any`, `Void`, `Optional<T>`, and `List<T>`. Component contract checking understands a deliberately small structural type model, while the optional TypeScript program pass performs deeper checks over generated virtual TypeScript.

```vx
#script
  prop title: String
  prop count: Optional<Int> = 0
  state products: List<Product> = []
  output selected: Product
#end script
```

## Expression representation

The language parser does not build a full JavaScript AST for every expression. It captures original expression text plus its source span. Compiler stages later parse that text where needed for dependency extraction, security checks, type inference, interpolation, or lowering.

## Component-contract assignability

The component contract checker currently recognizes important relationships including:

- exact normalized type equality;
- `Any`/`Unknown` acceptance;
- `Int` assignable to `Float`;
- `Null` or `T` assignable to `Optional<T>`;
- compatible `List<T>` element types;
- generic binding inference for component generics.

Unknown inferred expression types are not guessed into errors by that lightweight checker; deeper TypeScript checking may still report problems when enabled.
