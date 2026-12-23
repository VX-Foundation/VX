# Server forms

VX server forms are registered from compiler-generated form contracts and executed through `@vx-foundation/forms/server`. They are the server half of the Forms Progressive Enhancement 1.0 contract; JavaScript-enabled and JavaScript-disabled submissions reach the same registered form.

A server form owns a schema, action, method (`POST`, `PUT`, or `PATCH`), authorization (`public` or `authenticated`), CSRF policy (`required`, `same-origin`, or `disabled`), body/decoding policy, and structured result.

Native browser forms submit `POST`; VX uses `_vx_method` for `PUT`/`PATCH`. Generated internal form actions carry a validated `_vx_return` route hint, while enhanced requests send `x-vx-route`. The Router validates these hints against the same application/base path and uses `Referer` only as a compatibility fallback.

Form submissions accept `multipart/form-data`, `application/x-www-form-urlencoded`, or JSON. Schema validation runs in the server phase and validation failures return `422`. The default body limit is 16 MiB unless the application supplies `maxFormBodyBytes`/form-specific configuration.

Registered form actions execute inside the VX request runtime. Query/tag invalidations produced by the action are normalized and propagated through QueryClient/Render Fabric before success is returned; enhanced clients receive the same invalidation metadata for browser QueryClient revalidation.

See `docs/forms/README.md` for the full native/enhanced, focus, redirect, upload, cancellation, and security contract.
