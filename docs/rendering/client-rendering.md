# Client rendering

`render: "client"` means the server does not execute the route page/layout `renderComponent()` chain for the initial document.

## Initial response

For a matched client route the server still runs route matching, search decoding, middleware/loaders needed by the request path, metadata resolution setup, security headers, and document construction. The route HTML body itself is empty because `renderMatchedRoute()` skips server component rendering when `route.policy.render === "client"`.

The document contains the VX application root, hydration state, and the configured client entry when one is available. The server creates client-rendered routes with effective `full` hydration ownership so the browser can mount the route branch.

## Browser mount

The generated browser entry:

1. locates `#vx-app`;
2. reads `__VX_STATE__` if present;
3. creates/reuses `QueryClient` and `StoreRegistry`;
4. creates the application router;
5. calls `router.start()`;
6. loads the matched client page/layout modules;
7. executes route loaders or navigation payload transport;
8. mounts the route branch.

The client router creates a hydration registry when the server root has `data-vx-ssr` and `adoptServerDocument` is false. On a client-rendered route there is no page DOM to claim, so generated component code creates the required nodes and the route becomes browser-owned.

## When to use it

Use client rendering for deliberately browser-centric applications where initial route HTML is not required. Do not choose it merely to obtain interactivity: server routes with `full` or `islands` hydration already support interactive components.
