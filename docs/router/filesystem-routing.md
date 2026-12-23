# Filesystem routing

`src/pages` is reserved for route modules. The scanner recursively walks directories, with a default maximum graph depth of 64 and maximum of 5,000 route entries.

Canonical reserved files include:

```text
page.vx
layout.vx
loading.vx
error.vx
not-found.vx
route.json
loader.ts
middleware.ts
endpoint.ts
```

For compatibility, `_layout.vx`/`+layout.vx`, `_loading.vx`/`+loading.vx`, `_error.vx`/`+error.vx`, `_not-found.vx`/`+not-found.vx`, `_route.json`/`+route.json`, `_loader.*`/`+loader.*`, `_middleware.*`/`+middleware.*`, and `_endpoint.*`/`+endpoint.*` are also recognized.

Directories beginning with `.` or `_` are not traversed as route directories. Symbolic-link cycles or duplicated canonical directories are diagnosed instead of recursively traversed.
