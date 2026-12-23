# Static rendering

`render: "static"` uses the server component renderer but declares that the route is intended for generated materialization rather than request-only rendering.

When `render` becomes `static` and an inherited generation policy is still `dynamic`, route normalization changes generation to `static` automatically. Explicit configuration can still choose a compatible generated mode.

## Static deployment path

The official `static` deployment adapter:

1. requires both client and server build outputs;
2. imports the compiled server entry;
3. calls `generateStaticEntries()`;
4. runs `application.render(pathname)` for each entry;
5. writes `client/<route>/index.html`;
6. writes generated `robots.txt` and `sitemap.xml` when enabled;
7. writes `vx.static.json` with route/file metadata.

Dynamic parameters require explicit `generation.entries`.

## Important limit

The current static deployment adapter does not advertise incremental static regeneration. Adapter capability analysis rejects applications that require incremental generation when the selected adapter cannot preserve ISR semantics.

The adapter also does not currently emit a separate provider-specific `404.html` artifact automatically. Not-found handling is a server/router runtime behavior unless a deployment integration adds an appropriate static fallback outside this adapter.
