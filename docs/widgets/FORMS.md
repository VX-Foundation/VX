# FORMS

This generated guide groups 13 canonical widgets used for control, form scenarios.

## Widgets

- [Button](./components/Button.md) — `<button>`, 13 properties, 3 events.
- [Checkbox](./components/Checkbox.md) — `<input>`, 14 properties, 3 events.
- [Combobox](./components/Combobox.md) — `<div>`, 11 properties, 3 events.
- [DatePicker](./components/DatePicker.md) — `<input>`, 5 properties, 1 events.
- [FieldGroup](./components/FieldGroup.md) — `<fieldset>`, 3 properties, 0 events.
- [FileUpload](./components/FileUpload.md) — `<input>`, 4 properties, 1 events.
- [Form](./components/Form.md) — `<form>`, 7 properties, 2 events.
- [Input](./components/Input.md) — `<input>`, 23 properties, 5 events.
- [Radio](./components/Radio.md) — `<input>`, 11 properties, 1 events.
- [Select](./components/Select.md) — `<select>`, 16 properties, 3 events.
- [Slider](./components/Slider.md) — `<input>`, 15 properties, 3 events.
- [Switch](./components/Switch.md) — `<input>`, 9 properties, 1 events.
- [TextArea](./components/TextArea.md) — `<textarea>`, 20 properties, 4 events.

## Guidance

- Start from the canonical native widget and compose higher-level application behavior through VX components when needed.
- Preserve accessible names, keyboard behavior, focus visibility, deterministic SSR output, and stable collection identity.
- Use Visual roles for styling; do not maintain independent native-element/property maps in application code.
