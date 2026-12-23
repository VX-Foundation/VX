# Links and declarative navigation

The native `Link` widget lowers to an anchor, and the application router intercepts eligible same-origin anchors. Normal browser semantics remain the boundary.

The router does not intercept an anchor when it has `data-vx-router-ignore`, `download`, a target other than `_self`, `rel="external"`, or a different origin. Modified clicks and non-primary mouse buttons are also left to the browser.

```vx
Link("Reports") { href: "/reports" }
```

An anchor with `data-vx-replace` uses history replacement. `data-vx-preload="none"` disables intent/visible preloading for that anchor.

Hash-only navigation on the current pathname/search is left to the browser instead of forcing a route transition.
