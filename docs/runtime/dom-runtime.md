# Direct DOM runtime

VX client rendering writes directly to DOM nodes. The core helpers include `setText`, `setAttribute`, `setProperty`, `setStyle`, `setStyles`, `setWidgetProperty`, `on`, `onWidgetEvent`, `markWidget`, and `markViewSource`.

The target layer exposes namespace-aware DOM primitives such as `createDOMElement`, `setDOMAttributeNS`, `listenDOMEvent`, Shadow DOM attachment, and custom-element helpers.

Generated code owns these calls. Application authors should prefer `.vx` widgets/Visual unless they are implementing a runtime integration.

DOM updates do not use a virtual DOM diff. Fine-grained effects update the specific text/property/style/structural range that depends on reactive state.
