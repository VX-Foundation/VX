# Error handling

`ServerPlatformOptions.onError` can map an unhandled platform failure to either a `Response` or `ServerErrorResult`.

```ts
onError({ request, requestId, error }) {
  return {
    status: 503,
    code: 'UPSTREAM_UNAVAILABLE',
    message: 'Service temporarily unavailable.',
    expose: true
  };
}
```

Without an explicit exposed message, 5xx errors return `Internal Server Error`. Platform-generated error JSON is `no-store`.

Default status mapping includes `504` for platform timeout, `499` for an AbortError, and `500` otherwise.

The Router application also has `onError(error, request)` for render/route concerns. `createServerApplication()` logs Router failures through the active ServerPlatform context and then calls the user Router hook.
