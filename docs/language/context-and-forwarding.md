# Context and forwarding

Components can provide/inject typed context values and explicitly opt into forwarding capabilities.

```vx
#script
  provide theme: String = "dark"
  inject locale: String = "en"

  forward attributes
  forward events
  forward class
  forward style
#end script
```

`provide` requires a type and expression. `inject` requires a type and may provide a fallback expression.

Forwarding is closed to four capability names: `attributes`, `events`, `class`, and `style`. The component contract records each capability as a boolean. The view must contain a valid forwarding target marker for forwarding to have a legal destination, and compiler validation rejects duplicate or undeclared forwarding shapes.

Context is also relevant to render-fragment caching: current fragment cache keys do not automatically include component-context values, so cached fragments depending on context are rejected until the dependency is explicitly represented in the cache key model.
