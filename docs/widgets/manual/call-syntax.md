# Call syntax

Some widgets define a `callProperty`, allowing the most common text/value to be passed in parentheses.

Examples include:

```vx
Button("Save")
Link("Documentation") { href: "/docs" }
Text("Hello")
Title("Overview")
Input(email)
```

The canonical registry currently defines call properties for Accordion, Badge, Button, DatePicker, Input, Link, Select, Text, TextArea, and Title.

Call syntax is only shorthand for the registry-declared property. Do not invent positional arguments for widgets with `callProperty: null`.

Use the per-widget reference to see the exact call property.
