# Canonical widgets vs custom VX components

Widgets and custom components solve different layers.

```text
Canonical widget
  -> compiler-owned native primitive
  -> registry contract
  -> stable native lowering

Custom .vx component
  -> application/package abstraction
  -> props/outputs/content/parts/forwarding contract
  -> can compose widgets and Visual
```

Use a widget for the primitive semantic building block. Use a component when you need reusable state, actions, multi-widget structure, custom outputs, content composition, visual parts or domain behavior.

Imported component contracts currently receive richer structural/type validation than canonical primitive props. Do not recreate the widget registry as wrappers solely to change syntax; build components for meaningful abstraction.
