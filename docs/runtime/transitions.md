# Runtime transitions

The low-level transition engine supports element phases `enter`, `exit`, and `update`, plus route and shared-element transitions.

`transitionElement()` uses the Web Animations API when available. It defaults to 180 ms, honors delay/easing/fill, cancels or reverses an existing opposite transition when possible, and can be owned by a `ResourceOwner`.

`runRouteTransition()` uses `document.startViewTransition()` only when available and not skipped/reduced-motion. `runSharedElementTransition()` temporarily assigns safe `viewTransitionName` values.

`prefersReducedMotion()` disables non-essential runtime transitions. The runtime does not polyfill the browser View Transitions API.
