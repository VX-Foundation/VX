# Layouts

A `layout.vx` is inherited by descendant routes. Nested layouts are ordered from outermost to innermost.

A route layout must declare and render the required `route` content region:

```vx
#script
  content route: required
#end script

#view
  View @shell {
    Link("Home") { href: "/" }
    Content(route)
  }

  @shell {
    flow: vertical
  }
#end view
```

If either the `content route: required` declaration or `Content(route)` rendering is missing, the scanner emits `VX_ROUTE_LAYOUT_OUTLET`.

Layouts can contribute queries, actions, forms, and `#meta`. Static layout metadata is merged before page metadata. Dynamic metadata is resolved by compiled modules at runtime.
