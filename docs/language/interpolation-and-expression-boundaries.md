# Expressions and `{{ ... }}` string interpolation

Most VX expressions are captured as raw source text. The compiler later parses them in context rather than the language package eagerly converting every expression into its own JavaScript AST.

VX also supports `{{ expression }}` interpolation **inside an expression that is itself a string literal**.

```vx
#script
  prop user: Object
  state count: Int = 0
#end script

#view
  Text("Hello {{ user.name }} — {{ count }} items")
#end view
```

The interpolation pass first parses the whole source expression with TypeScript. It expands braces only when the entire expression is a normal string literal or no-substitution template literal. It does not rewrite arbitrary non-string JavaScript source that happens to contain `{{ ... }}` text.

The emitted expression concatenates literal segments with `String(expression)` conversions. Empty interpolation bodies are ignored.
