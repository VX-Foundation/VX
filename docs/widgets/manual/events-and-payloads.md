# Events and payloads

Widget event bindings use `=>`.

```vx
Button("Save") {
  click => save()
}

Input {
  change => setQuery($event)
  keyDown => handleKey($event)
}
```

The runtime normalizes several common events. `Input`, `TextArea`, and `Slider` `change` observe the native `input` event. Checkbox/radio change payloads return checked state; other value controls return their value. `keyDown`/`keyUp` expose the key, and media `timeUpdate` exposes current time.

Known aliases include `mouseEnter`, `mouseLeave`, `keyDown`, `keyUp`, `timeUpdate`, `dragStart`, `dragEnd`, and `end`.

## Current higher-level event boundary

The registry contains some semantic event names such as `onClose`, `onToggle`, `onTabChange`, `onDismiss`, `onEndReached`, and `onRefresh`. The generic DOM runtime does not currently synthesize all of those higher-level semantics; unrecognized names are lowered to a lower-cased DOM event name and therefore fire only if that event is actually dispatched. Consult each widget reference and do not assume every semantic output has framework-synthesized behavior today.
