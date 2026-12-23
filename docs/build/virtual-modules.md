# Virtual build modules

The bundler uses explicit virtual module IDs as the bridge between compiler/router output and Vite.

Public IDs include:

```text
virtual:vx-app
virtual:vx-browser-app
virtual:vx-server-app
virtual:vx-edge-app
virtual:vx-node-app
virtual:vx-endpoints
virtual:vx-route-manifest
virtual:vx-component/<id>
virtual:vx-style/<id>
virtual:vx-foundation.css
virtual:vx-dev-styles.css
```

The plugin resolves these to NUL-prefixed internal IDs so they cannot collide with ordinary project files.

## Browser entry

`virtual:vx-browser-app` imports the foundation stylesheet, configured static `styles.files`, Router application factory, query/store hydration support, island hydration, and the development DevTools bridge. The generated entry owns router startup and HMR disposal/preservation.

## CSS virtual modules

`virtual:vx-style/<id>` exposes compiler-generated Visual CSS for a component artifact. Development also has `virtual:vx-dev-styles.css`, which concatenates the currently compiled artifact CSS in stable component-id order.
