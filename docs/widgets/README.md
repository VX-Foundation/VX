# VX Widgets

VX Widgets are the framework's canonical native UI primitives. The registry currently contains **44 compiler-known widgets** across **12 categories**, with client/SSR native lowering, generated contracts, Visual integration, form integration, accessibility/security semantics, and tooling metadata driven from one canonical registry.

## Complete manual

The professional manual is maintained under [`docs/widgets/manual/`](./manual/README.md). Start with:

- [Getting started](./manual/getting-started.md)
- [Architecture](./manual/architecture.md)
- [Registry and contracts](./manual/registry-and-contracts.md)
- [Syntax and usage](./manual/syntax-and-usage.md)
- [Events and payloads](./manual/events-and-payloads.md)
- [Visual styling](./manual/visual-styling.md)
- [Accessibility](./manual/accessibility.md)
- [SSR, hydration, and output](./manual/ssr-hydration-and-output.md)
- [Framework contract](./manual/framework-contract.md)
- [Production checklist](./manual/production-checklist.md)

## Generated widget reference

Exact per-widget contracts are generated under [`docs/widgets/components/`](./components/) from the canonical registry and primitive public contracts. Category summaries are generated beside this file.

## Composite widgets are components

Widgets that declare a `#view` — Accordion, Avatar, Badge, Breadcrumb, Combobox, DataTable, DatePicker, Drawer, FileUpload, Modal, Popover, Skeleton, Spinner, Tabs, Toast, Tooltip and VirtualList — are compiled as components wherever they are used. No import is needed: the compiler ships their source and adds the component to the project.

```vx
#view
  Modal @sheet {
    open: open
    title: "Settings"
    onClose => open = false

    Text("Body")

    content footer {
      Button("Done") { click => open = false }
    }
  }

  @sheet { gap: lg }
#end view
```

- Named regions are filled with `content <name> { ... }`; everything else goes to the default region.
- A visual role on the widget (`Modal @sheet`) styles its `root` part, and `class`, `id`, ARIA and `data-*` attributes are forwarded to that same node.
- Call syntax passes the widget's main property: `Accordion("Title")`, `Badge("New")`, `Combobox(value)`, `DatePicker(value)`.
- Overlays and grouping widgets (Modal, Drawer, Popover, Tabs, Accordion) may contain buttons, links and inputs.
- Importing a component of the same name replaces the built-in widget in that file.
- State is controlled by the page: the widget reports `onClose`, `onToggle`, `onPageChange`, `onChange` and the page updates the property it passed in.

## Application usage

Widgets are used directly in VX `#view` syntax. `@vx-foundation/widgets` exports registry/contract metadata; it does not export JavaScript component values named `Button`, `Modal`, and so on.
