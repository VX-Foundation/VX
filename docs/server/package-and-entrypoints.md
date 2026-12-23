# Package and public entrypoints

`@vx-foundation/server` exports the main surface at the package root plus stable subpaths for common server concerns.

## Root

```ts
import {
  createServerApplication,
  createServerPlatform,
  createSessionManager,
  defineEndpoint,
  json
} from '@vx-foundation/server';
```

The package root re-exports `types`, cookies, sessions, middleware, body parsing, responses, security, observability, rate limiting, authorization, endpoints, environment helpers, request context, platform, and application integration.

## Published subpaths

The current `package.json` publishes:

- `@vx-foundation/server/cookies`
- `@vx-foundation/server/sessions`
- `@vx-foundation/server/middleware`
- `@vx-foundation/server/security`
- `@vx-foundation/server/observability`
- `@vx-foundation/server/node`

Other helpers are available from the package root today. Importing internal source paths is not part of the public compatibility contract.
