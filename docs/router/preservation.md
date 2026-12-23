# Route state, scroll, and focus preservation

`preserve` contains three booleans: `state`, `scroll`, and `focus`.

The current defaults are:

```json
{
  "state": false,
  "scroll": true,
  "focus": true
}
```

When state preservation is enabled, the client can retain mounted route branches in a bounded preserved-route cache. `maxPreservedRoutes` defaults to 20; older preserved branches are disposed when the limit is exceeded.

Navigation snapshots capture scroll position and, when possible, focused element identity plus text-control selection. Pop navigation restores scroll and focus according to route policy. New navigation focuses a suitable route start target such as `[autofocus]`, `main`, `h1`, or `[data-vx-route-focus]` when focus preservation is enabled.
