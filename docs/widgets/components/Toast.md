# Toast

Toast is a feedback widget lowered to `<div>` in client and SSR output.

## Canonical public contract

```vx
#script
  prop title: String = ""
  prop message: String = ""
  prop variant: String = "info"
  prop visible: Bool = true
  prop duration: Optional<Number> = 5000
  prop dismissible: Bool = true
  prop ariaLive: String = "polite"
  prop class: String = ""
  output onDismiss: Void
#end script
```

## Metadata

| Field | Value |
|---|---|
| Category | `feedback` |
| Native element | `<div>` |
| Call property | none |
| Groups | `container` |
| Runtime defaults | none |

## Properties

| Name | Type | Default | Required |
|---|---|---|---|
| `title` | `String` | `""` | no |
| `message` | `String` | `""` | no |
| `variant` | `String` | `"info"` | no |
| `visible` | `Bool` | `true` | no |
| `duration` | `Optional<Number>` | `5000` | no |
| `dismissible` | `Bool` | `true` | no |
| `ariaLive` | `String` | `"polite"` | no |
| `class` | `String` | `""` | no |

## Events and outputs

| Name | Payload |
|---|---|
| `onDismiss` | `Void` |

## Content regions

| Name | Cardinality | Required |
|---|---|---|
| — | — | — |

## Usage shape

```text
#view
  Toast
#end view
```

## Current framework boundary

- Direct canonical lowering uses the generated native-element contract; internal prototype `#view` code in a primitive source is not automatically mounted as a component implementation.
- Registry types/defaults/required flags are public contract metadata; current native-widget analysis strongly validates names/scope but not every type/required rule with custom-component structural assignability.
- Event names are public contracts, but only the runtime-normalized/native event paths actually fire automatically; higher-level semantic outputs require an implementation that dispatches them.

## Production guidance

- Prefer Toast over recreating its <div> contract through an untyped wrapper.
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
