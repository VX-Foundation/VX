# Rendering performance

VX performance comes from choosing ownership deliberately rather than treating every page as a fully hydrated application.

## Choose the smallest client ownership

- `hydration: none` for truly non-interactive server/static pages.
- `islands` for server-first pages with isolated interactivity.
- `full` when the complete server branch needs client behavior.
- `render: client` only when the route is intentionally browser-owned.

## Avoid confusing cache and generation

Static generation reduces request rendering. Render Fabric cache reduces repeated rendering. Fragment cache reduces repeated component work inside dynamic pages. These solve different bottlenecks.

## Streaming

Streaming improves time-to-shell only when meaningful boundaries can finish independently. A route marked `stream` without deferred work still returns a normal complete document.

## CSS and client entry

Server/static documents receive compiled CSS through document assets. Do not require the client entry merely to make the page look correct. This keeps `hydration: none` and islands useful for JavaScript reduction.

## Query reuse

Hydrate server query state to prevent redundant immediate client requests. Keep serialized payloads bounded and avoid placing large application caches into hydration state.
