# Parser to AST boundary

The compiler receives an `ASTNode` from `@vx-foundation/language`; it does not re-tokenize source during normal compilation.

The root `ProgramNode` contains `TopLevelBlock[]` and an original file span. Script declarations, view nodes, Visual role declarations, metadata entries, and top-level model declarations preserve source spans.

Expressions are generally represented as:

```ts
interface ExpressionNode {
  kind: 'Expression';
  text: string;
  span: SourceSpan;
}
```

That design lets specialized compiler passes choose the right analysis technique. Dependency extraction may parse an expression with TypeScript, security checks may walk a syntax tree, Visual lowering may interpret token literals, and codegen may lower the same source text with scope-aware bindings.

The parser AST is therefore a syntax-preserving input model, not the final semantic IR.
