# Trusted proxies and deployment boundaries

Two options require explicit trust decisions:

- `trustRequestId` permits an incoming `x-request-id` to become the request identity when it passes syntax checks.
- `trustProxy` allows `x-forwarded-for`/`x-real-ip` to influence the default rate-limit key.

Both are false unless explicitly enabled.

Only enable them when the deployment boundary strips untrusted client-supplied forwarding/request-ID headers and replaces them with authoritative values.

The Node `toWebRequest()` derives the URL from `Host` and the configured origin; applications behind reverse proxies should ensure the adapter/proxy establishes the expected public origin and security policy rather than blindly trusting arbitrary forwarding headers.
