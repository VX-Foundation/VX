# Server middleware

Server platform middleware wraps the terminal handler in registration order.

```ts
const app = createServerPlatform(handler, {
  middleware: [
    async (context, next) => {
      context.logger.info('before');
      const response = await next();
      context.logger.info('after');
      return response;
    }
  ]
});
```

Execution is nested:

```text
a before
  b before
    handler
  b after
a after
```

A middleware entry may call `next()` at most once. A second call throws.

`withTimeout(timeoutMs)` is a standalone middleware helper that races downstream execution against a `408 Request Timeout` response. This is different from `ServerPlatformOptions.requestTimeoutMs`, which aborts the effective request and maps the platform deadline failure to `504`.

Router filesystem middleware is a separate route-lifecycle concept documented in the Router manual.
