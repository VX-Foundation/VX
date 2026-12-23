# View source maps

Client lowering records `ViewSourceMapEntry[]` alongside generated code. Entries identify source nodes such as widgets, text, `if`, `when`, and collections and map them to generated line ranges.

```ts
interface ViewSourceMapEntry {
  id: string;
  kind: 'widget' | 'text' | 'if' | 'when' | 'collection';
  span: SourceSpan;
  generated: { startLine: number; endLine: number };
}
```

These mappings support tooling/diagnostics without forcing generated JS to preserve one-to-one source formatting. They are not the same as the production JavaScript `.map` files generated later by the bundler; those build source maps are documented under `/build/source-maps`.
