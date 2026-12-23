# Route configuration

A route policy is static JSON. The public configuration fields are:

```text
name
render
preload
hydration
streaming
generation
cache
metadata
preserve
navigation
search
redirect
```

Directory configuration uses `route.json`, `_route.json`, or `+route.json`. Page-specific configuration uses `page.route.json`/`index.route.json`, or `<flat-name>.route.json`.

Unknown fields are rejected by `readRouteConfig()` with `VX_ROUTE_CONFIG_INVALID`; routing configuration is intentionally data-only and does not execute JavaScript.

Directory policy is inherited. Page-specific policy overlays it. Metadata is deeply merged through the router/SEO metadata merge contract; preservation and navigation fields are merged field by field.

## Navigation policy

`navigation` supports:

```json
{
  "navigation": {
    "trailingSlash": "never",
    "caseSensitive": true,
    "announce": true,
    "viewTransition": false
  }
}
```

`trailingSlash` accepts `preserve`, `always`, or `never`. `caseSensitive` controls static-segment matching. `announce` controls the router live-region announcement. `viewTransition` enables the route DOM transition integration.
