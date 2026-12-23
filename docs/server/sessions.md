# Sessions

`createSessionManager()` implements opaque server-side sessions. The browser cookie contains a random session ID plus an HMAC-SHA-256 signature; the actual session data and principal live in a `SessionStore`.

Defaults:

```text
cookie name   __Host-vx-session
Path          /
HttpOnly      true
Secure        true
SameSite      Lax
TTL           7 days
```

The signing secret must contain at least 32 bytes.

`ServerSession` supports `set`, `delete`, `regenerate`, and `destroy`, and exposes `principal`, creation/expiry timestamps, and dirty/new/destroyed state.

`rolling: true` refreshes expiry on otherwise-clean sessions.

`MemorySessionStore` is process-local. Use a durable/shared `SessionStore` in horizontally scaled production. The secure default cookie also means plain-HTTP local development needs an intentional development cookie override if browser persistence is required.
