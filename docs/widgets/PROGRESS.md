# PROGRESS

This generated guide groups 8 canonical widgets used for feedback scenarios.

## Widgets

- [ErrorSummary](./components/ErrorSummary.md) — `<div>`, 3 properties, 0 events.
- [FieldError](./components/FieldError.md) — `<span>`, 2 properties, 0 events.
- [FormError](./components/FormError.md) — `<div>`, 2 properties, 0 events.
- [ProgressBar](./components/ProgressBar.md) — `<progress>`, 6 properties, 0 events.
- [Skeleton](./components/Skeleton.md) — `<div>`, 3 properties, 0 events.
- [Spinner](./components/Spinner.md) — `<span>`, 2 properties, 0 events.
- [Toast](./components/Toast.md) — `<div>`, 9 properties, 1 events.
- [Tooltip](./components/Tooltip.md) — `<span>`, 3 properties, 0 events.

## Guidance

- Start from the canonical native widget and compose higher-level application behavior through VX components when needed.
- Preserve accessible names, keyboard behavior, focus visibility, deterministic SSR output, and stable collection identity.
- Use Visual roles for styling; do not maintain independent native-element/property maps in application code.
