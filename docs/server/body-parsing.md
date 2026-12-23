# Request body parsing

`parseRequestBody()` provides a bounded low-level parser for JSON, text, URL-encoded, multipart, and binary bodies.

```ts
const parsed = await parseRequestBody(request, {
  maxBytes: 1024 * 1024,
  maxFields: 1024,
  maxDepth: 64
});
```

Current defaults are 1 MiB, 1,024 fields, and nesting depth 64. JSON additionally has an implementation limit of 20,000 visited values.

Supported output variants are `empty`, `json`, `text`, `urlencoded`, `multipart`, and `binary`.

JSON keys named `__proto__`, `prototype`, or `constructor` are rejected. The parser validates both a declared `Content-Length` and the actual buffered byte count.

This helper buffers the body in memory; it is not a streaming multipart upload parser.
