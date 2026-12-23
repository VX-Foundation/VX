# Route preloading

Route `preload` supports `none`, `intent`, `visible`, and `eager`.

- `none`: automatic preloading is disabled.
- `intent`: same-origin anchors preload on pointer hover or focus.
- `visible`: anchors preload when observed by `IntersectionObserver`.
- `eager`: non-parameterized routes are scheduled at router startup.

`router.preload(url)` can request a preload explicitly unless the route policy is `none`, the route is redirect-only, or the route has no page.

Preload entries cache loaded modules and route data for the transition. Failures remove the preload entry so a later navigation can retry.

Parameterized routes are not eagerly preloaded because the router does not invent parameter values.
