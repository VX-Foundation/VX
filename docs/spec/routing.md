# Routing and Application Graph

Routes are discovered from `src/pages`. Static segments, parameters, optional parameters, and catch-all parameters form a deterministic matcher.

## Route modules

A route may provide:

- `page.vx`
- `layout.vx`
- `loading.vx`
- `error.vx`
- `not-found.vx`
- `endpoint.ts`
- `route.json`

Page and layout search metadata belongs in the colocated `#meta` region. Route JSON remains the static rendering, generation, navigation, redirect, and preservation policy surface. Metadata in route JSON is retained for compatibility during the unstable release line, but is not the primary authoring model.

## Rendering policy

`render` is `client`, `server`, or `static`. Generation is `dynamic`, `static`, or `incremental`. Incremental generation requires a revalidation interval.

Forms and request-specific sessions require dynamic generation. Streamed responses require dynamic generation.

## Navigation

Navigation is cancellable and preserves route boundaries, focus, scroll, transition ownership, and data invalidation. Route-specific code splitting MUST NOT preload unrelated lazy chunks.

## Endpoints and actions

Endpoint methods and server actions are trust boundaries. Inputs are parsed and validated before business logic. Authorization, origin, CSRF, body limits, timeout, rate limits, and safe errors belong to the server.
