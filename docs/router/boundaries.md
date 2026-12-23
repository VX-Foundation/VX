# Loading, error, and not-found boundaries

The router recognizes `loading.vx`, `error.vx`, and `not-found.vx`, including `_` and `+` compatibility names. Boundaries inherit down the route tree until a closer directory replaces them.

Client navigation mounts `loading.vx` while a target route is being prepared. If no loading boundary exists, the root is cleared during loading.

`error.vx` receives normal route props plus `error`. If no error boundary exists—or the boundary itself fails—the client clears the route root and calls `onError` when configured. Server errors return the closest route error boundary when possible, otherwise a generic 500 response.

Not-found resolution chooses the boundary with the most specific static prefix, then falls back to another available not-found boundary. Not-found metadata is forced to the private/noindex robots directive.
