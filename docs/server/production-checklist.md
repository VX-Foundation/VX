# Server production checklist

Before shipping a VX backend, verify each item against your deployment.

## Runtime boundary

- Use a supported Node release when importing `@vx-foundation/server`.
- Keep edge targets on adapter-compatible Router/runtime server APIs.
- Set the public origin and reverse-proxy behavior deliberately.

## Security

- Use a session signing secret of at least 32 bytes.
- Keep production session cookies Secure/HttpOnly with an intentional SameSite policy.
- Enable trusted proxy/request IDs only behind a sanitizing trusted boundary.
- Configure CSRF verification for authenticated actions/forms.
- Apply authorization separately from CSRF/CORS.
- Configure CSP/HSTS/Permissions Policy for the deployment.
- Bound request, endpoint, form, and action body sizes.

## Distributed state

- Replace memory session/rate-limit/form-flash/cache stores when multiple instances must share state.
- Configure Render Fabric shared cache/leases/purge integration when required by route policy.

## Operations

- Capture structured logs/traces without leaking secrets.
- Wire background work to the platform lifecycle.
- Handle graceful shutdown and drain traffic before the deadline.
- Monitor 429/4xx/5xx, timeouts, cache diagnostics, and server timing.
- Validate static-file cache policy/CDN behavior separately from application response caching.
