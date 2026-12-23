# Route, layouts, SEO, and rendering

The Route and SEO inspectors correlate the current browser location with the development route manifest and the metadata resolved into the live document.

## Current route

`currentRoute(manifest, pathname)` matches the current pathname against the route manifest. The Route tab can show:

- route path and optional name;
- page module;
- inherited layout chain;
- loading boundary;
- error boundary;
- not-found boundary;
- render mode;
- hydration policy;
- streaming policy;
- preload policy;
- generation policy in the manifest;
- route cache policy/tags/vary where present;
- declared queries/actions;
- declared route metadata.

The Router also emits a `route:current` observation after route adoption/navigation so runtime state and manifest information can share the same protocol.

## Layout inheritance

Layouts are reported in inherited order from the route manifest. DevTools does not infer layout ancestry from DOM nesting, because DOM structure can differ from filesystem/router composition.

## Resolved SEO

`inspectSEO(document)` reads metadata actually present in the browser document:

- `document.title`;
- description meta;
- robots meta;
- canonical link;
- document language;
- `og:*` Open Graph properties;
- `twitter:*` metadata.

The Router can additionally emit the resolved SEO record as `seo:current`.

The inspector deliberately distinguishes:

```text
declared route metadata
        ↓ resolver/router
resolved metadata
        ↓ SSR/navigation
live document metadata
```

This distinction is useful when debugging inheritance, title templates, canonical resolution, robots policy, or stale client-navigation head state.

## Rendering context

The Route inspector exposes policy metadata; it does not change rendering mode or hydration ownership. For the full semantics of client/server/static rendering, streaming, and hydration, use the Rendering manual.
