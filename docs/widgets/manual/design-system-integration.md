# Widgets and Design Systems

Design Systems do not replace the widget registry. They can supply tokens, roles, themes, variants, component contracts and mappings that are projected into the Visual/compiler system.

The separation is deliberate:

```text
Widget contract -> structure / behavior / native lowering
Design System   -> tokens / roles / design contracts
Visual          -> styling intent / CSS lowering
```

A Design System mapping can associate an external component identity with a VX component contract, but it is metadata validated against the Design System IR; it does not dynamically replace canonical widgets with arbitrary remote code.

Use `/project/design-systems` for provider/plugin/supply-chain documentation and `/visual` for styling semantics.
