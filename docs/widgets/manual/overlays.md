# Overlay widgets

The overlay category currently includes Drawer, Modal and Popover. Tooltip is classified as feedback, but shares some overlay-like placement concerns.

Canonical overlay widgets lower to registry-owned native elements (`dialog` for Modal, `div` for Drawer/Popover). The framework does not currently promise that the prototype primitive's internal focus trap/backdrop/close implementation is automatically instantiated by direct native lowering.

For production overlays verify:

- accessible name/description;
- focus entry and restoration;
- Escape/close behavior where required;
- background interaction policy;
- scroll ownership;
- deterministic SSR state;
- event behavior actually supported by the current runtime.

Use `Portal` only where the component/view architecture requires separate DOM ownership; it is a compiler special node, not a canonical widget.
