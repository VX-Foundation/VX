# `@vx-foundation/language` API reference

The public package currently exports the parser/tokenizer primitives and view-pattern parser surface from its root ESM entrypoint.

```ts
import {
  DiagnosticCodes,
  parse,
  Scanner,
  tokenize,
  BLOCK_KINDS,
  isBlockKind,
  parseViewPattern
} from '@vx-foundation/language';
```

Important public shapes are exported through `@vx-foundation/types`, including `ProgramNode`, block nodes, script declarations, view nodes, `SourcePosition`, `SourceSpan`, and `Diagnostic`.

## `parse(source, filePath)`

Returns:

```ts
{
  ast: ProgramNode;
  diagnostics: Diagnostic[];
}
```

## `tokenize(source, filePath)`

Finds top-level block/model boundaries and returns tokens plus tokenizer diagnostics. It does not perform the full `#script`, `#meta`, or `#view` parse by itself.

## `Scanner`

A position-tracking parser utility. It is public because tooling may need consistent source-position behavior, but application code normally uses the compiler/tooling stack rather than hand-parsing `.vx` files.
