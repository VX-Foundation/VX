# Static deployment adapter

The official `static` adapter is the concrete implementation that turns generated route entries into files.

## Required build products

It expects:

```text
dist/client/
dist/server/<server entry>
```

The adapter imports the server renderer even though the final deployment is static. This keeps static HTML semantically identical to server rendering instead of maintaining a second template engine.

## Output

For `/docs/getting-started` the adapter writes:

```text
dist/client/docs/getting-started/index.html
```

It also writes:

```text
dist/client/vx.static.json
```

with `{ routeId, pathname, file, revalidateSeconds? }` records and produces static `robots.txt`/`sitemap.xml` when the SEO subsystem enables them.

## Path safety

Every generated path segment is decoded and rejected if it is empty, `.`, `..`, contains `/`, `\\`, or NUL. Generated route paths cannot escape the client output directory.
