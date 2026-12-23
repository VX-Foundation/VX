# Raw CSS escape hatch

Visual provides one explicit escape hatch for CSS that cannot be expressed through the typed property vocabulary:

```vx
@special {
  css { "clip-path: polygon(0 0, 100% 0, 90% 100%, 0 100%)" }
}
```

The body must be a quoted CSS string. It is stored on the local role and emitted inside that role's generated selector.

## Important boundary

`css { "..." }` intentionally bypasses the normal property/value lowering path. It therefore does not receive the same typed property mapping or unsafe-value sentinel checks that ordinary Visual declarations receive.

Treat it as an auditable escape hatch, not as the primary styling model.

## Design-system resource distinction

The Design System pipeline forbids arbitrary URL injection in governed resource properties and expects integrity-pinned assets. Raw CSS is a separate author-owned escape hatch. Do not use raw CSS to claim that an external Design System provider can bypass its resource/security contract.

## Prefer the vocabulary first

Before using raw CSS, check `/visual/properties`. If the requirement is reusable and broadly useful, extending the compiler-owned Visual vocabulary is preferable to spreading raw CSS strings throughout application code.

The block still belongs to the rule of its role: it may only contain declarations. A value containing `{`, `}` or `<` is rejected with `VX_VISUAL_INVALID_RAW_CSS`, and a selector combinator argument must be a single selector (group alternatives with `:is(a, b)`).
