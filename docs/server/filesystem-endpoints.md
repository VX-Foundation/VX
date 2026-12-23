# Filesystem endpoints and endpoint adapters

Router endpoints are discovered from files such as `endpoint.ts` or the supported flat endpoint convention. `@vx-foundation/server` can adapt a typed `DefinedEndpoint` to that file-system route shape with `createRouteEndpointHandler()`.

```ts
export const POST = createRouteEndpointHandler(createUser);
```

The adapter can receive route params plus an existing request runtime, locals, signal, session, background-work hook, logger, and trace from the Router server.

If no request runtime is supplied, the adapter creates and disposes one itself. Fallback background tasks are awaited before the endpoint response returns; when Router/ServerPlatform supplies `waitUntil`, the surrounding platform owns that background lifecycle instead.
