# Combobox

Combobox is a control widget lowered to `<div>` in client and SSR output.

## Canonical public contract

```vx
#script
  prop value: Optional<String>
  prop placeholder: String = "Search..."
  prop options: List<Any> = []
  prop open: Bool = false
  prop disabled: Bool = false
  prop required: Bool = false
  prop ariaLabel: String = "Combobox"
  prop class: String = ""
  output onChange: String
  output onSearch: String
  output onOpenChange: Bool
  content default: optional
#end script
```

## Metadata

| Field | Value |
|---|---|
| Category | `control` |
| Native element | `<div>` |
| Call property | `value` |
| Groups | `control`, `formControl`, `interactive` |
| Runtime defaults | none |

## Properties

| Name | Type | Default | Required |
|---|---|---|---|
| `value` | `Optional<String>` | — | no |
| `placeholder` | `String` | `"Search..."` | no |
| `options` | `List<Any>` | `[]` | no |
| `open` | `Bool` | `false` | no |
| `disabled` | `Bool` | `false` | no |
| `required` | `Bool` | `false` | no |
| `ariaLabel` | `String` | `"Combobox"` | no |
| `class` | `String` | `""` | no |

## Events and outputs

| Name | Payload |
|---|---|
| `onChange` | `String` |
| `onSearch` | `String` |
| `onOpenChange` | `Bool` |

## Content regions

| Name | Cardinality | Required |
|---|---|---|
| `default` | `optional` | no |

## Usage shape

```text
#view
  Combobox("value") {
    Text("Projected content")
  }
#end view
```

## Current framework boundary

- Direct canonical lowering uses the generated native-element contract; internal prototype `#view` code in a primitive source is not automatically mounted as a component implementation.
- Registry types/defaults/required flags are public contract metadata; current native-widget analysis strongly validates names/scope but not every type/required rule with custom-component structural assignability.
- Event names are public contracts, but only the runtime-normalized/native event paths actually fire automatically; higher-level semantic outputs require an implementation that dispatches them.

## Production guidance

- Prefer Combobox over recreating its <div> contract through an untyped wrapper.
- Use Visual roles for appearance and layout instead of introducing independent widget-specific CSS maps.
- Bind only documented properties and events; unknown inputs are compiler diagnostics.
- Cover normal, loading, empty, error, disabled, and reduced-motion behavior when relevant.
- Provide a meaningful accessible name.
- Verify keyboard-only operation and visible focus.
- Test invalid, disabled, loading, and empty states where supported.
- Keep property values deterministic between server and client.
- Avoid unnecessary client hydration for static output.
- Dispose event, observer, timer, and subscription ownership when the widget leaves the tree.
- Keep server validation authoritative and reconcile field errors by stable field name.
