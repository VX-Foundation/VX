# Node response compression

`startNodeServer({ compression: true })` can gzip eligible responses when the request accepts gzip and `CompressionStream` exists.

The current implementation compresses response types matching text/* or application/json, javascript, xml, or svg+xml. It skips responses without bodies, existing `Content-Encoding`, and statuses 204/304.

Compression deletes `Content-Length` and appends `Vary: Accept-Encoding`.

Current Node adapter compression is gzip-only. Brotli selection, compression quality tuning, and precompressed static variants are not exposed by this helper.
