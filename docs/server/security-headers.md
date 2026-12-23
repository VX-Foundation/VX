# Security headers

`applySecurityHeaders()` supplies a server-platform baseline while preserving application headers that are already set.

By default the platform can add:

```text
X-Content-Type-Options: nosniff
Referrer-Policy: strict-origin-when-cross-origin
X-Frame-Options: DENY
Cross-Origin-Opener-Policy: same-origin
Cross-Origin-Resource-Policy: same-origin
Content-Security-Policy: default-src 'self'; base-uri 'self'; frame-ancestors 'none'; object-src 'none'; form-action 'self'
```

HSTS is not automatically invented; `strictTransportSecurity` must be explicitly configured. Permissions Policy is also opt-in.

The Router document renderer has its own CSP/nonce requirements for SSR and stream patches. When composing both layers, define the application policy intentionally so one layer does not accidentally contradict the other.
