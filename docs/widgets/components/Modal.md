# Modal

Modal is a overlay widget lowered to `<dialog>` in client and SSR output.

## Canonical public contract

```vx
#script
  prop open: Bool = false
  prop title: String = ""
  prop closeable: Bool = true
  prop dismissOnBackdrop: Bool = true
  prop dismissOnEscape: Bool = true
  prop ariaLabel: Optional<String>
  prop ariaDescribedBy: Optional<String>
  prop slot: String = "modal"
  prop class: String = ""
  output onClose: Void
  content default: optional
  content header: optional
  content footer: optional
#end script
```

## Metadata

| Field | Value |
|---|---|
| Category | `overlay` |
| Native element | `<dialog>` |
| Call property | none |
| Groups | `container`, `interactive` |
| Runtime defaults | none |

## Properties

| Name | Type | Default | Required |
|---|---|---|---|
| `open` | `Bool` | `false` | no |
| `title` | `String` | `""` | no |
| `closeable` | `Bool` | `true` | no |
| `dismissOnBackdrop` | `Bool` | `true` | no |
| `dismissOnEscape` | `Bool` | `true` | no |
| `ariaLabel` | `Optional<String>` | — | no |
| `ariaDescribedBy` | `Optional<String>` | — | no |
| `slot` | `String` | `"modal"` | no |
| `class` | `String` | `""` | no |

## Events and outputs

| Name | Payload |
|---|---|
| `onClose` | `Void` |

## Content regions

| Name | Cardinality | Required |
|---|---|---|
| `default` | `optional` | no |
| `header` | `optional` | no |
| `footer` | `optional` | no |

## Usage shape

```text
#view
  Modal {
    Text("Projected content")
  }
#end view
```

## Current framework boundary

- Direct canonical lowering uses the generated native-element contract; internal prototype `#view` code in a primitive source is not automatically mounted as a component implementation.
- Registry types/defaults/required flags are public contract metadata; current native-widget analysis strongly validates names/scope but not every type/required rule with custom-component structural assignability.
- Event names are public contracts, but only the runtime-normalized/native event paths actually fire automatically; higher-level semantic outputs require an implementation that dispatches them.

## Production guidance

- Prefer Modal over recreating its <dialog> contract through an untyped wrapper.
- Use Visual roles for appearance and layout instead of introducing independent widget-specific CSS maps.
- Bind only documented properties and events; unknown inputs are compiler diagnostics.
- Cover normal, loading, empty, error, disabled, and reduced-motion behavior when relevant.
- Provide a meaningful accessible name.
- Verify keyboard-only operation and visible focus.
- Test invalid, disabled, loading, and empty states where supported.
- Restore focus to the invoker after closing.
- Keep property values deterministic between server and client.
- Avoid unnecessary client hydration for static output.
- Dispose event, observer, timer, and subscription ownership when the widget leaves the tree.
- Use keyed children when collection identity matters.
