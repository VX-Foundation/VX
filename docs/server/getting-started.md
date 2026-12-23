# Getting started with VX Server

Start with the Web-standard `Request` and `Response` model. VX adds a request-scoped platform around it rather than replacing HTTP with a proprietary transport.

## Install

```bash
npm install @vx-foundation/server
# pnpm add @vx-foundation/server
# yarn add @vx-foundation/server
# bun add @vx-foundation/server
```

The published package supports Node.js `>=22.11.0 <23 || >=24.11.0 <25` and is ESM-only.

## Minimal platform

```ts
import { createServerPlatform, json } from '@vx-foundation/server';

const app = createServerPlatform(async (context) => {
  return json({
    ok: true,
    requestId: context.requestId,
    pathname: context.url.pathname
  });
});

const response = await app.handle(new Request('https://example.com/health'));
```

## Full VX application

For a Router-generated application, use `createServerApplication()`. It composes the Router server with the optional server platform so sessions, locals, logging, background work, security, and rate limiting can surround SSR/endpoints/actions.

```ts
import { createServerApplication } from '@vx-foundation/server';

const app = createServerApplication({
  routes,
  endpoints,
  platform: {
    applicationId: 'store',
    createLocals: async () => ({ region: 'us' })
  }
});
```

The build normally generates the route/endpoint records. Application code should not hand-maintain generated route records.
