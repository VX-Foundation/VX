# Server and client boundaries

The compiler partitions declarations using the `side` recorded by the parser. Client view expressions are also treated as client-partition expressions for security validation.

```vx
#script
  server action loadSecret(): String {
    return process.env.SECRET
  }

  state visible: Bool = true
#end script
```

The partition pass rejects known client access to host/server globals and secrets, including environment access through `process.env`, `Bun.env`, or `Deno.env`, and known Node/host APIs. Client declarations cannot synchronously depend on server declarations; server declarations cannot capture client state.

Server declarations can call ordinary project modules imported with their file extension (`import { db } from "../lib/db.ts"`); see [Static imports and VX modules](./imports-and-modules.md#server-modules). Those bindings are server-only.

## Access rules cover operations too

The sign-in, role and permission rule of a folder (its `route.json` and layouts) applies to everything declared under it: pages, endpoint files, and the server actions, streams and forms declared by its pages and layouts. An endpoint or action answers `401`/`403` instead of redirecting to the sign-in page; a form post keeps the redirect. An action declared by a shared layout can be called from any route that uses that layout and allows the caller.

Values crossing a server action/query/component boundary must use supported serializable contract types. Moving code behind a `server` declaration does not automatically make arbitrary class instances, functions, DOM nodes, or process handles transportable.
