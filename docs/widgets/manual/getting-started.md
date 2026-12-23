# Getting started with Widgets

VX projects use widgets directly in a `.vx` `#view` block. There is no per-widget JavaScript import.

```vx
#script
  action save() { }
#end script

#view
  View @page {
    Title("Account")
    Text("Manage your profile.")
    Button("Save") @primaryAction {
      click => save()
    }
  }

  @primaryAction {
    surface: raised
  }
#end view
```

`View`, `Title`, `Text`, and `Button` are compiler-known widget names. The compiler resolves each through the canonical widget registry and lowers it to a native element in both client and server output.

## Package requirement

Official application templates include `@vx-foundation/widgets`. The framework's generated registry, compiler, runtime and tooling share the same widget contract. Do not copy primitive definitions into an application.

## Typical workflow

1. Pick the semantic widget that matches the interaction or content.
2. Bind only documented properties and events.
3. Attach Visual roles for styling/layout.
4. Use content regions where the widget contract exposes them.
5. Verify keyboard, accessible name, focus and error behavior.
6. Check the generated per-widget reference for native lowering/defaults/current limitations.

## Raw HTML is not the application primitive contract

The supported view-lowering contract is the canonical widget registry plus imported VX components and compiler-owned special nodes such as `Content`, `Dynamic`, and `Portal`. Do not rely on arbitrary HTML-tag-shaped widget names as a public app API.
