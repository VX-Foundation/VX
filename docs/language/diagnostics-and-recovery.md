# Language diagnostics and parser recovery

Parser diagnostics use stable `VX1xxx` codes grouped by stage.

## Top-level structure

`VX1001`–`VX1006` cover unknown/unterminated/duplicate/mismatched blocks, generic syntax errors, and superseded top-level blocks.

## `#script`

`VX1101`–`VX1104` cover unknown declarations, expected tokens, unterminated action/effect/lifecycle bodies, and superseded script statements.

## `#view`

`VX1201`–`VX1224` cover view grammar, roles, control flow, patterns, collections, Visual exports, keyframes, pseudo-elements, selectors, and raw CSS parsing.

Each `Diagnostic` contains `code`, `message`, `severity`, and a `SourceSpan`, with optional `suggestion` and `notes`. The parsers attempt line/block recovery so independent errors can still be reported after a malformed declaration.

Compiler diagnostics use semantic names such as `VX_STATE_MUTATION_OUTSIDE_ACTION`, `VX_COMPONENT_REQUIRED_PROP`, or `VX_CLIENT_FORBIDDEN_ACCESS`; see `/compiler/diagnostics` for the later stages.
