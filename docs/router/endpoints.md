# Route endpoints

HTTP endpoints live in the route tree and share path parsing and inherited middleware.

Directory endpoint:

```text
src/pages/api/users/endpoint.ts    /api/users
```

Flat endpoint:

```text
src/pages/api/users.endpoint.ts    /api/users
```

Supported method exports are `DELETE`, `GET`, `HEAD`, `OPTIONS`, `PATCH`, `POST`, and `PUT`.

```ts
export async function GET(context) {
  return Response.json({ ok: true });
}
```

An endpoint module that exports none of the supported HTTP method names receives `VX_ROUTE_ENDPOINT_EMPTY`. Endpoint conflicts are checked independently from page-route conflicts.
