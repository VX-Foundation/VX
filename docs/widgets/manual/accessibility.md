# Widget accessibility

Widgets intentionally start from native elements where possible, but native lowering is only the foundation. Application authors remain responsible for meaningful labels, keyboard flows, focus visibility, error messaging, state communication and content alternatives.

## Framework assistance

The runtime applies several semantics automatically:

- `Icon` defaults to `aria-hidden="true"` when it has no accessible label.
- Decorative `Image` can receive empty alt/presentation semantics.
- IFrame sandbox/trust behavior is explicit.
- `_blank` links receive `noopener noreferrer`.
- form bindings coordinate invalid/described-by state.
- Visual semantic roles can apply navigation/dialog/loading/link/title semantics.

## Author responsibilities

Always test with keyboard-only navigation and accessibility tooling. Provide alt text for informative images, `title` for embedded frames, clear form labels/errors, accessible overlay naming/focus behavior, and non-color-only feedback.

Framework semantics do not make an inaccessible interaction automatically accessible if the application omits its required label/focus/keyboard model.
