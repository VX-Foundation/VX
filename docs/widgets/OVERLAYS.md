# OVERLAYS

This generated guide groups 3 canonical widgets used for overlay scenarios.

## Widgets

- [Drawer](./components/Drawer.md) — `<aside>`, 5 properties, 1 events.
- [Modal](./components/Modal.md) — `<dialog>`, 10 properties, 1 events.
- [Popover](./components/Popover.md) — `<div>`, 7 properties, 2 events.

## Guidance

- Start from the canonical native widget and compose higher-level application behavior through VX components when needed.
- Preserve accessible names, keyboard behavior, focus visibility, deterministic SSR output, and stable collection identity.
- Use Visual roles for styling; do not maintain independent native-element/property maps in application code.
