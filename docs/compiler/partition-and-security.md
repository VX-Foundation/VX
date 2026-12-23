# Client/server partition and security validation

`validatePartitioning()` checks declaration dependencies and view expressions after the reactive graph is built.

The security analyzer recognizes forbidden client access to host/runtime globals and environment-secret paths. Current forbidden globals include `process`, `Deno`, `Bun`, `__dirname`, and `__filename`; known Node module identifiers include `fs`, `path`, `os`, `child_process`, `worker_threads`, `net`, `tls`, `http`, and `https`.

Client declarations that reference server declarations are diagnosed. Server declarations that capture client declarations are diagnosed. View expressions execute in the client partition and cannot directly contain server secrets/host APIs.

This is a compile-time barrier, not a substitute for server authorization. A protected server endpoint/action must still authorize each request at runtime.
