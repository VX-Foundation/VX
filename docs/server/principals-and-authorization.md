# Principals and authorization

A session principal has an ID plus optional roles, permissions, and claims.

```ts
session.principal = {
  id: 'user-42',
  roles: ['admin'],
  permissions: ['billing.read']
};
```

`authorizeServerRequest()` evaluates an `AuthorizationPolicy` with `authenticated`, roles, permissions, mode `all|any`, and an optional async predicate.

`requireAuthorization(policy)` converts that check into platform middleware. Failure returns JSON with `VX_SERVER_FORBIDDEN`, status `401` when no principal exists and `403` when a principal exists but is insufficient.

Authorization middleware is application policy. It does not create or authenticate principals by itself.
