# Full hydration

With server-rendered HTML and `hydration: "full"`, the generated browser router creates a `HydrationRegistry` for `#vx-app` and mounts the normal client page/layout branch against existing DOM.

Generated component code calls helpers such as:

```text
claimHydrationElement()
claimHydrationComment()
claimHydrationText()
```

A successful claim reuses the server node. Reactive effects, event handlers, form bindings, visual dynamic properties, component ownership, and lifecycle hooks are then attached by the normal client component factory.

## Finalization

After the initial route branch mounts, the router:

1. marks hydration complete;
2. removes `data-vx-ssr` from the root;
3. disposes the hydration registry.

Subsequent client navigations create/mount normal client DOM rather than hydrating the original server response.

## Default mismatch behavior

The generated router does not expose a route-level hydration recovery option. It uses the runtime default (`patch`) because no custom recovery mode is passed by the browser entry.
