# Compiler architecture

VX separates syntax recognition, semantic validation, target-neutral IR, and target-specific lowering.

```text
Language package
  tokenizer → regional parsers → AST
                 ↓
Component resolver
  canonical filesystem/package graph
                 ↓
Analyze pass
  graph + data + types + Visual + accessibility + partitioning
                 ↓
Lower pass
  client DOM module + server render/action module
                 ↓
Project compiler
  isolated ESM artifacts + CSS + source map + render manifest
                 ↓
Bundler
  route graphs, chunks, assets, adapters
```

This separation is intentional. The parser does not need filesystem access; the component resolver owns module boundaries; semantic passes do not need to emit JS; and the bundler does not reinterpret `.vx` syntax itself.

The compiler consumes and produces target-neutral contracts from `@vx-foundation/types`, allowing tooling and alternate build layers to reason about the same graph without embedding runtime objects.
