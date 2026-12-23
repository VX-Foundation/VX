# Styling widgets with Visual

Visual is the native styling system for widgets.

```vx
#view
  Button("Create account") @primaryAction

  @button {
    surface: raised
  }

  @primaryAction uses @button {
    surface: primary
    tone: inverse
    corner: lg
    when hover { elevation: sm }
  }
#end view
```

A widget can attach at most **one structural role plus one semantic role**. Two structural roles or two semantic roles on the same widget are rejected.

Compiler-known leaf widgets cannot accept structural layout roles intended for containers. The analyzer can also warn when a semantic role's intent does not match the widget group, such as interactive intent on a non-interactive primitive.

Visual roles, Design System roles, imported Visual modules and local roles all feed the same compiler-owned Visual pipeline. Do not create a second widget-specific CSS contract.
