# Widgets are native framework primitives

This document replaces the legacy "standalone widgets" description. In the current VX architecture, `@vx-foundation/widgets` is the canonical registry/contract package for the framework's native widgets; it is not an optional JavaScript component library.

Application UI uses widget names directly inside `.vx` `#view` blocks:

```vx
#script
  action save() { }
#end script

#view
  View @page {
    Title("Account")
    Button("Save") { click => save() }
  }
#end view
```

Do **not** use legacy examples such as `import { Modal, Toast } from "@vx-foundation/widgets"`; those component values are not public package exports.

For the complete current documentation, see [`docs/widgets/README.md`](./widgets/README.md) and the manual under [`docs/widgets/manual/`](./widgets/manual/README.md).
