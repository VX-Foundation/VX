# `#script` overview

`#script` is a declaration language, not a free-form JavaScript module. The parser recognizes a closed set of declarations and lifecycle directives, while action/effect/lifecycle bodies and most expressions retain JavaScript/TypeScript-like source text for compiler analysis.

## Current declaration keywords

```text
import
generic
prop
model
schema
form
provide
inject
forward
const
state
derive
query
cache
action
effect
store
output
content
part
```

Lifecycle directives are:

```text
@mount
@update
@unmount
```

`reaction` is recognized only to emit the superseded-syntax diagnostic; use `effect`.

## Modifiers

Before most declarations, the parser accepts:

```text
server
export
```

in either sequence. `server` changes the execution side to server; `export` marks a public headless declaration where that declaration kind is eligible for the module contract.

`cache fragment` is already server-owned and explicitly rejects `server` or `export` modifiers.
