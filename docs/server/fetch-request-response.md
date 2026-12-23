# Fetch Request and Response model

VX server APIs use the Web `Request`, `Response`, `Headers`, `URL`, `FormData`, and `ReadableStream` primitives.

A handler receives a `ServerRequestContext`, not a Node `IncomingMessage`:

```ts
const platform = createServerPlatform(async ({ request, url, responseHeaders }) => {
  responseHeaders.set('x-app', 'store');
  return new Response(`GET ${url.pathname}`);
});
```

This is intentional: network adapters translate platform-specific requests into the Fetch model at the boundary.

## HEAD

The ServerPlatform finalizer removes the response body for `HEAD` requests while retaining status and headers.

## Response helpers

The package includes `json()`, `text()`, `redirect()`, `noContent()`, and `stream()`. They create normal Web `Response` objects and do not introduce a custom response class.
