# SSR, static output, hydration, and client navigation

VX treats metadata as part of the document contract, not as a side effect of browser hydration.

## Server rendering

The server resolves application SEO policy with route metadata before finalizing the document head.

The rendered head may contain:

- `<title>`
- description meta
- robots meta
- canonical link
- alternate-language links
- Open Graph tags
- Twitter tags
- custom named metadata
- JSON-LD scripts

When the VX server runtime owns the HTTP response, it also emits `X-Robots-Tag` when a robots directive is resolved.

## Static output

Static documents use the same metadata resolution contract. Metadata needed for document identity or search policy must not require client JavaScript to appear. The generated HTML contains the robots `<meta>` directive when required. If a static file is served by a CDN or web server rather than the VX server runtime, HTTP `X-Robots-Tag` is controlled by that host; configure an equivalent deployment header there when you require both HTML and HTTP enforcement.

This is especially important for pages configured with no client hydration.

## `hydration: none`

A non-hydrated route still receives server/static document metadata. Title, description, canonical, social tags, JSON-LD, and robots metadata are not coupled to a client runtime bootstrap.

## Client navigation

When the router takes ownership of a new route, VX resolves metadata again and updates the live document.

The client metadata manager updates:

- `document.title`
- `document.documentElement.lang`
- description
- robots
- canonical
- Open Graph values
- Twitter values
- alternate links
- JSON-LD
- custom metadata

## Stale metadata cleanup

Framework-managed metadata nodes receive an internal ownership marker. When a route no longer needs a managed item, VX removes it rather than leaving stale metadata from the previous page.

This is important for image arrays, alternate links, JSON-LD arrays, and custom metadata.

## Initial document defaults

The client remembers the document's initial title and language. If a later resolved route has no title/language, the client can restore those original defaults instead of leaving values from a previously visited route.

## Consistency rule

For a given route state, metadata should resolve consistently on server and client. Avoid using browser-only values to produce a different title, canonical, or robots policy after hydration.

## Error and boundary behavior

Router error/boundary handling can apply private robots metadata to error-owned views so transient or error content is not accidentally treated like the normal canonical page.

Search policy remains enforced by the resolver; a route cannot override a globally disabled indexing policy during client navigation.
