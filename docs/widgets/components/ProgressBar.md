# ProgressBar

ProgressBar is a feedback widget lowered to `<progress>` in client and SSR output.

## Canonical public contract

```vx
#script
  prop value: Float
  prop max: Optional<Float> = 100
  prop variant: Optional<String> = "determinate"
  prop size: Optional<String> = "medium"
  prop color: Optional<String> = "primary"
  prop showLabel: Optional<Bool> = false
#end script
```

## Metadata

| Field | Value |
|---|---|
| Category | `feedback` |
| Native element | `<progress>` |
| Call property | none |
| Groups | none |
| Runtime defaults | none |

## Properties

| Name | Type | Default | Required |
|---|---|---|---|
| `value` | `Float` | — | yes |
| `max` | `Optional<Float>` | `100` | no |
| `variant` | `Optional<String>` | `"determinate"` | no |
| `size` | `Optional<String>` | `"medium"` | no |
| `color` | `Optional<String>` | `"primary"` | no |
| `showLabel` | `Optional<Bool>` | `false` | no |

## Events and outputs

| Name | Payload |
|---|---|
| — | — |

## Content regions

| Name | Cardinality | Required |
|---|---|---|
| — | — | — |

## Usage shape

```text
#view
  ProgressBar {
    value: 50.0
  }
#end view
```

## Current framework boundary

- Direct canonical lowering uses the generated native-element contract; internal prototype `#view` code in a primitive source is not automatically mounted as a component implementation.
- Registry types/defaults/required flags are public contract metadata; current native-widget analysis strongly validates names/scope but not every type/required rule with custom-component structural assignability.
- Event names are public contracts, but only the runtime-normalized/native event paths actually fire automatically; higher-level semantic outputs require an implementation that dispatches them.

## Production guidance

- Prefer ProgressBar over recreating its <progress> contract through an untyped wrapper.
- Use Visual roles for appearance and layout instead of introducing independent widget-specific CSS maps.
- Bind only documented properties and events; unknown inputs are compiler diagnostics.
- Cover normal, loading, empty, error, disabled, and reduced-motion behavior when relevant.
- Provide a meaningful accessible name.
- Verify keyboard-only operation and visible focus.
- Test invalid, disabled, loading, and empty states where supported.
- Keep property values deterministic between server and client.
- Avoid unnecessary client hydration for static output.
- Dispose event, observer, timer, and subscription ownership when the widget leaves the tree.
