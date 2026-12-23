# DataTable

DataTable is a data widget lowered to `<table>` in client and SSR output.

## Canonical public contract

```vx
#script
  prop items: List<Any> = []
  prop page: Number = 1
  prop pageSize: Number = 10
  prop totalItems: Optional<Number>
  prop sortBy: Optional<String>
  prop sortDirection: String = "asc"
  prop ariaLabel: String = "Data Table"
  prop emptyMessage: String = "No records found"
  prop class: String = ""
  output onPageChange: Number
  output onSortChange: String
  output onRowClick: Any
  content default: optional
  content header: optional
  content pagination: optional
#end script
```

## Metadata

| Field | Value |
|---|---|
| Category | `data` |
| Native element | `<table>` |
| Call property | none |
| Groups | `container` |
| Runtime defaults | none |

## Properties

| Name | Type | Default | Required |
|---|---|---|---|
| `items` | `List<Any>` | `[]` | no |
| `page` | `Number` | `1` | no |
| `pageSize` | `Number` | `10` | no |
| `totalItems` | `Optional<Number>` | — | no |
| `sortBy` | `Optional<String>` | — | no |
| `sortDirection` | `String` | `"asc"` | no |
| `ariaLabel` | `String` | `"Data Table"` | no |
| `emptyMessage` | `String` | `"No records found"` | no |
| `class` | `String` | `""` | no |

## Events and outputs

| Name | Payload |
|---|---|
| `onPageChange` | `Number` |
| `onSortChange` | `String` |
| `onRowClick` | `Any` |

## Content regions

| Name | Cardinality | Required |
|---|---|---|
| `default` | `optional` | no |
| `header` | `optional` | no |
| `pagination` | `optional` | no |

## Usage shape

```text
#view
  DataTable {
    Text("Projected content")
  }
#end view
```

## Current framework boundary

- Direct canonical lowering uses the generated native-element contract; internal prototype `#view` code in a primitive source is not automatically mounted as a component implementation.
- Registry types/defaults/required flags are public contract metadata; current native-widget analysis strongly validates names/scope but not every type/required rule with custom-component structural assignability.
- Event names are public contracts, but only the runtime-normalized/native event paths actually fire automatically; higher-level semantic outputs require an implementation that dispatches them.

## Production guidance

- Prefer DataTable over recreating its <table> contract through an untyped wrapper.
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
