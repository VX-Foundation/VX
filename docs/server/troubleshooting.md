# Server troubleshooting

## Session cookie is never stored locally

The default session cookie is `Secure` and `__Host-`. A plain HTTP development origin cannot persist it in a normal browser. Use HTTPS locally or an intentional development-only cookie configuration; do not weaken production defaults globally.

## Every instance has a different session/rate-limit state

`MemorySessionStore`, `createMemoryRateLimiter()`, and the default form flash/cache stores are process-local. Use shared production backends when requests can land on different instances.

## `x-forwarded-for` is ignored

That is the safe default. Set `trustProxy: true` only when an authoritative proxy strips spoofed headers.

## Request became 504

`requestTimeoutMs` creates an aborting platform deadline. Inspect logs/traces and make downstream work honor `context.signal`.

## CORS preflight is rejected

Ensure the Origin is approved and the configured methods/headers match the browser request. CORS does not replace endpoint authorization.

## Edge build imports Node server modules

`@vx-foundation/server` imports Node APIs. For an edge target, use the Router/runtime server surfaces supported by the edge adapter rather than importing the Node-oriented server platform into edge code.
