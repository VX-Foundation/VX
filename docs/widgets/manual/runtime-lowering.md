# Runtime lowering

The compiler does not ship a runtime class instance per canonical widget. It lowers the widget directly to its registry-owned native element and installs the framework semantics needed for identity, properties, events, forms and Visual.

Client helpers include `markWidget`, `setWidgetProperty`, and `onWidgetEvent`. Server lowering applies generated defaults and specialized server form/media/security handling before serializing HTML.

This is why internal primitive source code must not be treated as a runtime implementation guarantee. The public guarantee is the generated `WidgetDefinition` plus compiler/runtime behavior verified by the lowering gates.

Special compiler nodes such as `Content`, `Dynamic`, and `Portal` are separate from the 44 canonical widgets.
