# Server actions and RPC client

A `server action` compiled from `.vx` is registered in the generated server module and represented in the browser by `createServerAction()` wrapped in a managed `createAction()`.

Client transport currently posts to:

```text
/_vx/rpc/<encoded action name>
```

unless a different low-level endpoint is supplied. Requests use `application/vnd.vx.action+json`, same-origin credentials, current route metadata, and the CSRF token from `<meta name="vx-csrf">` when present.

The response is decoded with the server serialization contract. Query/tag invalidation carried in the response is applied to the supplied QueryClient.

Compiler-generated server action contracts currently default to authenticated authorization and required CSRF. Server action execution is separate from SSR rendering; trying to execute a generated server action during SSR render is intentionally rejected.
