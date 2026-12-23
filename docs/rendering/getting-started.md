# Getting started with rendering

Rendering policy is configured per route through `route.json` or an inherited route configuration. Start by choosing the initial execution model, then add hydration or generation only when the route needs it.

## Client-owned route

```json
{
  "render": "client"
}
```

The server returns the VX document shell. It does not call the page server renderer. The generated browser entry starts `createVXApplication()`, loads the route modules, runs the client route pipeline, and mounts the page/layout branch.

## Server-rendered route with islands

```json
{
  "render": "server",
  "hydration": "islands",
  "streaming": "blocking",
  "generation": { "mode": "dynamic" }
}
```

The server renders layouts and the page to HTML. Interactive compiler-known component boundaries are marked as islands, serialized into `__VX_STATE__`, and hydrated by the browser entry.

## Static HTML route

```json
{
  "render": "static",
  "hydration": "none",
  "generation": { "mode": "static" }
}
```

The static deployment adapter executes the compiled server renderer during deployment and writes deterministic `index.html` documents for generated route entries. With `hydration: "none"`, no application hydration state or client entry is emitted.

## Before choosing a mode

Use client rendering when the route is intentionally browser-owned. Use server rendering when first-response HTML, progressive enhancement, SEO, server loaders/forms, or selective hydration matter. Use static rendering when the page can be materialized from deterministic build-time entries and your deployment adapter supports the required generation semantics.
