# Rendering errors and boundaries

VX has separate client and server boundary paths but keeps route boundary ownership consistent.

## Server

A server render failure invokes the nearest inherited route `error` module when available. The boundary receives route props plus a sanitized public error object. If the error boundary itself fails, the server returns a generic `Internal Server Error` response.

Not-found rendering selects the most specific route-owned `not-found` boundary whose parent path matches the request, falling back to another available route not-found boundary. If none exists, the server returns plain `Not Found`.

## Client

Client navigation uses route `loading`, `error`, and `not-found` modules. A navigation error mounts the route error boundary if available; otherwise the route root is cleared and the application error hook is invoked.

## Streaming

A deferred boundary rejection is serialized as an empty/error stream payload. Stream delivery does not expose arbitrary thrown server exception text to the browser payload.
