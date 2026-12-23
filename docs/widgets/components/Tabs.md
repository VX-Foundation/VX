# Tabs

Tabs is a navigation widget lowered to `<div>` in client and SSR output.

## Canonical public contract

```vx
#script
  prop activeTab: String = ""
  prop orientation: String = "horizontal"
  prop ariaLabel: Optional<String>
  prop class: String = ""
  output onTabChange: String
  content default: optional
  content panels: optional
#end script
```

## Metadata

| Field | Value |
|---|---|
| Category | `navigation` |
| Native element | `<div>` |
| Call property | none |
| Groups | `container`, `interactive` |
| Runtime defaults | none |

## Properties

| Name | Type | Default | Required |
|---|---|---|---|
| `activeTab` | `String` | `""` | no |
| `orientation` | `String` | `"horizontal"` | no |
| `ariaLabel` | `Optional<String>` | — | no |
| `class` | `String` | `""` | no |

## Events and outputs

| Name | Payload |
|---|---|
| `onTabChange` | `String` |

## Content regions

| Name | Cardinality | Required |
|---|---|---|
| `default` | `optional` | no |
| `panels` | `optional` | no |

## Usage shape

```text
#view
  Tabs {
    Text("Projected content")
  }
#end view
```

## Current framework boundary

- Direct canonical lowering uses the generated native-element contract; internal prototype `#view` code in a primitive source is not automatically mounted as a component implementation.
- Registry types/defaults/required flags are public contract metadata; current native-widget analysis strongly validates names/scope but not every type/required rule with custom-component structural assignability.
- Event names are public contracts, but only the runtime-normalized/native event paths actually fire automatically; higher-level semantic outputs require an implementation that dispatches them.

## Production guidance

- Prefer Tabs over recreating its <div> contract through an untyped wrapper.
- Use Visual roles for appearance and layout instead of introducing independent widget-specific CSS maps.
- Bind only documented properties and events; unknown inputs are compiler diagnostics.
- Cover normal, loading, empty, error, disabled, and reduced-motion behavior when relevant.
- Provide a meaningful accessible name.
- Verify keyboard-only operation and visible focus.
- Test invalid, disabled, loading, and empty states where supported.
- Keep property values deterministic between server and client.
- Avoid unnecessary client hydration for static output.
- Dispose event, observer, timer, and subscription ownership when the widget leaves the tree.
- Use keyed children when collection identity matters.
