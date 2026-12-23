# Lexical Structure

## Top-level regions

The tokenizer recognizes exactly `#script`, `#meta`, and `#view`, plus top-level `model Name { ... }` declarations. Duplicate regions, unmatched endings, unknown regions, and unterminated regions are diagnostics.

`#data`, `#state`, `#logic`, and `#style` are superseded syntax. Visual roles belong inside `#view`.

## Identifiers

The current scanner is ASCII-oriented. `Scanner.readIdentifier()` requires `[A-Za-z_]` for the first character and accepts `[A-Za-z0-9_.]` afterwards. Specialized subgrammars may be narrower. Arbitrary Unicode identifiers are not a current parser guarantee.

## Comments and whitespace

`//` line comments are recognized by the regional parsers in comment-aware positions. Indentation is not semantic. Expressions can contain balanced brackets and quoted strings while the parser searches for the declaration delimiter.

## Expressions and interpolation

Most expressions are preserved as raw source text plus spans and are analyzed by the compiler. `{{ expression }}` interpolation is expanded only when the complete VX expression is itself a string literal/no-substitution template literal.

## Source positions

AST nodes and diagnostics use original-file line, column, and absolute offsets through `SourceSpan`.
