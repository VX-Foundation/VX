# Relational selectors

Visual exposes an explicit set of selector-combinator blocks for cases that require a relation to other DOM nodes.

The current parser recognizes:

`child`, `has`, `not`, `sibling`, `adjacent`, `is`, and `where`.

```vx
@list {
  child("li") {
    borderBottom: subtle
  }
}
```

```vx
@card {
  has("[aria-expanded=\"true\"]") {
    elevation: md
  }
}
```

The selector argument is required. The block body still uses Visual properties, so property validation continues to apply.

The compiler prefixes the relation with the generated scoped selector for the owning role. This feature is more explicit than placing a raw selector string into ordinary role syntax.

Use relational selectors when DOM relationship is intrinsic to the component's Visual contract. Prefer widget state/roles when the styling represents semantic state already modeled by VX.
