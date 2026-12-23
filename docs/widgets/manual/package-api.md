# `@vx-foundation/widgets` package API

The package is the registry/contract package behind native widget support. Its public TypeScript/JavaScript API exports metadata, not runtime component values.

Current public exports include:

```text
WidgetCategory
WidgetGroup
WidgetPropertyContract
WidgetEventContract
WidgetContentContract
WidgetDefinition
PrimitiveName
PRIMITIVE_NAMES
WIDGET_REGISTRY
PRIMITIVE_SOURCES
PRIMITIVE_CONTRACT_SOURCES
```

Application view code normally does **not** write:

```ts
import { Button } from '@vx-foundation/widgets'
```

because `Button` is not a JavaScript component export. Write `Button(...)` inside VX `#view` syntax and let the compiler use the registry.
