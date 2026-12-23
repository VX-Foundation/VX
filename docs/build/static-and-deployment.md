# Static generation and deployment adapters

`static` is a build target, while `adapter` selects deployment materialization. The official `static` adapter supports `browser + server + static`.

The static deployment path executes the compiled server renderer with `runStaticAdapter()` and writes one document per generated route entry into `dist/client`:

```text
/               → client/index.html
/docs           → client/docs/index.html
/products/42    → client/products/42/index.html
```

It also writes `robots.txt`/`sitemap.xml` when the server application provides them and records generated routes in `vx.static.json`.

The static deployment directory includes `_headers` with long-lived immutable caching for `/assets/*` and revalidation for other paths.

## Deployment phase

After target compilation and asset/icon processing, the selected adapter receives a `DeploymentContext` containing `outDir`, `clientDir`, server/edge entry paths when available, the hashed client entry, and adapter options.

Adapter output is validated: every returned file must exist inside `outDir`, must not be a symbolic link, and the optional `primaryEntry` cannot escape the output tree.
