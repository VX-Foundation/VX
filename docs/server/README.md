# VX Server & Backend

VX Server is the production backend layer for request-scoped execution, HTTP boundaries, sessions, authorization, typed endpoints, forms/actions integration, security headers, observability, Node hosting, and Render Fabric integration. This manual documents the implementation that ships in the framework today and separates the Node-oriented `@vx-foundation/server` package from the Fetch-style Router server runtime used by deployment adapters.

## What belongs to Server

The backend stack is layered rather than being one monolithic HTTP server:

```text
HTTP / adapter
    ↓
@vx-foundation/server platform        Node-oriented platform services
    ↓
Router ServerApplication              routes, endpoints, forms/actions, SEO, rendering
    ↓
Runtime request context               request-scoped state and server rendering
    ↓
Response / stream
```

Use the chapters below in order when you are building a production backend. The API reference and framework contract at the end are intended for exact implementation lookup.

## Core boundaries

- `@vx-foundation/server` provides request context, middleware, cookies, sessions, authorization, CORS, rate limiting, logging/tracing, typed endpoint helpers, Node hosting, static-file serving, and environment parsing.
- `@vx-foundation/router/server` owns filesystem route execution, server actions/forms integration, SEO HTTP behavior, SSR/static rendering, navigation payloads, and Render Fabric.
- `@vx-foundation/runtime/server` owns request runtime, server actions, CSRF token primitives, document rendering, serialization, and server render context.
- `@vx-foundation/forms/server` owns server-form registration, decoding, schema validation, CSRF policy, flash state, and form result handling.

## Current implementation limits

The manual calls these out where relevant: memory sessions/rate limits/form-flash are process-local; `@vx-foundation/server` itself imports Node APIs and is not the edge runtime; the server package does not ship an ORM/database abstraction; secrets are schema-read from the server environment but the `secret` marker is metadata rather than automatic redaction; and trusted-proxy behavior must be explicitly enabled only behind a sanitizing proxy boundary.
