# Rendering policy

`render` supports `client`, `server`, and `static`. `hydration` supports `full`, `islands`, and `none`. `streaming` supports `blocking` and `stream`.

The scanner enforces important combinations:

- `render: static` cannot stay on dynamic generation.
- generated routes cannot use client-only rendering;
- streamed routes must use server rendering;
- streamed routes must use dynamic generation;
- streamed routes cannot cache the complete route response;
- routes containing server forms must remain dynamic;
- routes containing server forms cannot cache the complete route response.

For a client-rendered route, the server-side document context uses full hydration when server infrastructure renders the bootstrap document. This is an implementation detail of the current runtime; `route.policy.hydration` remains meaningful for server/static routes.
