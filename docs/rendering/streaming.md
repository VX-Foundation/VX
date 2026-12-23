# Streaming SSR

VX streaming is a server-delivery mode, not a hydration mode.

```json
{
  "render": "server",
  "streaming": "stream",
  "generation": { "mode": "dynamic" }
}
```

The route scanner enforces the current safe combinations:

- streaming requires `render: "server"`;
- streaming requires dynamic generation;
- complete-route cache must be `none`/absent;
- generated static/incremental routes cannot stream.

## Document transport

`renderDocument()` returns a `ReadableStream<Uint8Array>` only when the server context uses streaming **and** at least one deferred boundary exists. Otherwise it returns the complete HTML string even if the route policy says `stream`.

When a real stream is produced:

1. the opening document and shell HTML are sent first;
2. deferred promises race independently;
3. each completed boundary is serialized into a non-executable `script[data-vx-stream]` payload;
4. the nonce-protected bootstrap replaces the matching comment range;
5. the final hydration state/client entry and closing document are sent after deferred work settles.

Request abort and stream cancellation terminate outstanding document delivery and trigger cleanup.
