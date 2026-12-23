# Cookies

`CookieJar` parses incoming Cookie headers and accumulates outgoing `Set-Cookie` values.

Supported options are `domain`, `path`, `expires`, `maxAge`, `httpOnly`, `secure`, `sameSite`, `partitioned`, and `priority`.

Security rules are enforced:

- `SameSite=None` requires `Secure`;
- `Partitioned` requires `Secure`;
- `__Host-` requires `Secure`, `Path=/`, and no Domain;
- `__Secure-` requires `Secure`;
- control characters and invalid names/domains/paths are rejected.

`CookieJar.delete()` emits an expired cookie with `Max-Age=0`.

Cookies are transport/storage primitives. VX does not automatically encrypt arbitrary cookie values.

## Enum values

`SameSite` accepts `Strict`, `Lax`, or `None`. `CookiePriority` accepts `Low`, `Medium`, or `High`.
