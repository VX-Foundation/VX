# Response helpers and arbitrary streams

The server package exposes small helpers around Web `Response`:

```ts
json({ ok: true })
text('ready')
redirect('/login')
noContent()
stream(readable)
```

`redirect()` accepts only `301`, `302`, `303`, `307`, or `308` and defaults to `303`.

`json()` sets `application/json; charset=utf-8` unless the caller already supplied a content type. `text()` behaves similarly for `text/plain`.

`stream()` does not implement VX SSR streaming by itself; it wraps an arbitrary `ReadableStream<Uint8Array>`. Router SSR stream boundaries are a higher-level rendering feature documented under Rendering.
