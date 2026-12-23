# Page and layout rendering

Server and client renderers compose route layouts in the same logical order.

## Server composition

The server renders the page first, then wraps it from the deepest layout to the outermost layout. The child HTML is passed through the layout `route` content provider.

```text
page
 ↓
inner layout
 ↓
outer layout
 ↓
#vx-app
```

## Client composition

The client loader imports page and layout modules. `mountRouteModules()` creates the page instance first, then creates layouts from inner to outer and provides the child fragment through the same route content contract.

## Hydration consistency

Because server and client compilation use the same component contracts and source ids, full hydration can claim the server-generated layout/page DOM. Island hydration instead adopts the server document and activates only island ranges until the first client navigation.
