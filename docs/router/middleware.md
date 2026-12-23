# Route middleware

Middleware modules export `middleware(context, next)` or a default middleware function.

Root directory middleware has application scope. Nested directory middleware has group scope. Page-specific middleware has route scope. The scanner preserves this order in each route record.

```ts
export async function middleware(context, next) {
  if (!context.locals?.user) return { redirect: '/login', status: 302 };
  return next();
}
```

Middleware may return `void`, `true`, `false`, a `Response`, or a route redirect result. Calling `next()` more than once is rejected. Middleware runs before loaders; after loaders finish, the middleware context receives the merged route data.

The router runtime does not treat middleware as a client-only authorization boundary. Server-side authorization must still be enforced where protected data/actions are served.
