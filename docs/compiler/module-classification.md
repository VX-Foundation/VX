# Module classification

The compiler classifies local `.vx` files using `classifyModule()`:

```text
no #view
  → headless

#view with no widget children
+ at least one exported top-level role
+ every top-level role exported
  → visual

otherwise with #view
  → component
```

The shared `ComponentModuleKind` type also includes `interop`. Local parsed `.vx` classification does not synthesize `interop`; that kind is used by interoperability infrastructure.

This classification controls legal imports and lowering. A component is a default import; headless/Visual exports are named. Visual modules cannot contain widgets, and component modules cannot be consumed as named headless exports.
