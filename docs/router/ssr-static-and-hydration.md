# SSR, static output, and hydration

The route policy separates where HTML is produced (`render`), how artifacts are materialized (`generation`), and how interactive client behavior is attached (`hydration`).

Server routes can use blocking or streamed responses. Static routes require static/incremental generation. `hydration: none` is valid for server/static documents that do not need client interactivity; essential document metadata and styles must not depend on hydration.

Client navigation can use server-generated navigation payloads for non-client route transitions. In the current implementation, routes containing server forms require full document navigation rather than navigation-payload transitions.

SSR and client navigation use the same route graph and typed parameter/search decoding to avoid divergent routing semantics.
