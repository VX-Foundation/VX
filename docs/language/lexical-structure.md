# Lexical structure

The current parser is intentionally conservative. Source is read as UTF-8 text by the surrounding tooling, but identifiers recognized by `Scanner.readIdentifier()` are currently ASCII-oriented rather than Unicode identifiers.

## Identifiers

The scanner starts an identifier with:

```text
[A-Za-z_]
```

and continues with:

```text
[A-Za-z0-9_.]
```

The dot is therefore accepted inside many scanner-level names. More specialized grammars, such as action parameter names or collection bindings, use narrower identifier patterns without dots.

This is an implementation boundary of the current framework. Do not rely on arbitrary Unicode identifier names in `.vx` source today.

## Comments and whitespace

`//` line comments are skipped by the script/view sub-parsers where `skipWhitespaceAndComments()` is used. Indentation is conventional, not semantic. Expressions may contain nested parentheses/brackets/braces and quoted strings without prematurely ending at the surrounding declaration delimiter.

## String quoting

Expression scanning respects `"..."`, `'...'`, and template-literal backticks while finding expression boundaries. Static import and store source strings use quoted strings and are not dynamic expressions.

## Source positions

Every parser node records a `SourceSpan` with file path, line, column, and absolute offset. Sub-parsers are seeded with the absolute position where their region begins, so diagnostics point back to the original `.vx` file rather than to an extracted region buffer.
