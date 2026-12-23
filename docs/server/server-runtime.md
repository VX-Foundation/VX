# RequestRuntime and server runtime ownership

The ServerPlatform creates a `RequestRuntime` for each request through `@vx-foundation/runtime/server` and disposes it after the response lifecycle completes.

The runtime receives at least `requestId` and `applicationId`, and receives a session ID when a platform session exists.

Router endpoints can reuse the request runtime. Standalone typed endpoint adapters create a runtime only when one was not supplied.

This request runtime is separate from process-wide application state. Request-scoped runtime objects must not leak beyond their response/background lifecycle.
