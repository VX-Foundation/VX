# Request IDs, timeouts, and cancellation

VX generates a request ID with `randomUUID()` unless `trustRequestId: true` and a syntactically valid incoming `x-request-id` is supplied.

Accepted trusted IDs match `[A-Za-z0-9._:-]{8,128}`. Do not enable trust at an untrusted public boundary unless the upstream proxy replaces spoofed values.

## Request timeout

```ts
createServerPlatform(handler, {
  requestTimeoutMs: 10_000
});
```

The platform creates an AbortSignal linked to the original request. On timeout it aborts the effective request with `TimeoutError`; the default mapped status is `504`.

A client abort maps to status `499` when it reaches the platform error mapper.

## Streaming lifetime

The request runtime is not disposed when headers are returned if the response still has a body. VX wraps the stream and disposes the runtime when the stream ends, errors, or is cancelled.
