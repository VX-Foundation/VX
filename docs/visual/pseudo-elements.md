# Pseudo-elements

A local Visual role can contain a supported pseudo-element block. The parser currently accepts:

`before`, `after`, `placeholder`, `selection`, `firstLine`, `firstLetter`, `marker`, and `backdrop`.

```vx
@field {
  placeholder {
    tone: muted
    opacity: muted
  }
}
```

```vx
@badge {
  before {
    content: "•"
    color: sapphire-500
  }
}
```

Each pseudo block uses normal Visual property parsing and lowering. Unsupported pseudo names are rejected by the parser/compiler path rather than emitted as arbitrary selectors.

Pseudo rules are scoped to the generated class for the widget or Visual part that owns the role.
