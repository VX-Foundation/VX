# Pages and flat routes

`page.vx` is the canonical directory page. VX also supports flat `.vx` route files inside a route directory.

```text
src/pages/
├─ page.vx           /
├─ about.vx          /about
└─ products/
   ├─ page.vx        /products
   └─ featured.vx    /products/featured
```

`index.vx` remains a compatibility form for the directory route, but a directory cannot define both `page.vx` and `index.vx`; the scanner emits `VX_ROUTE_PAGE_COLLISION`.

Files whose basename starts with `_` or `+` are ignored as flat pages. Reserved boundary/layout names are not treated as route pages.

A flat route can have adjacent policy, loader, and middleware files, such as `featured.route.json`, `featured.loader.ts`, and `featured.middleware.ts`.
