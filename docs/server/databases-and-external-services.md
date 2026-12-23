# Databases and external services

VX Server intentionally does not ship an ORM, database connection pool, message broker, mail client, or vendor-specific cloud SDK.

Use `createLocals()` or application modules to expose request-safe service facades:

```ts
createLocals: async () => ({
  users: userRepository,
  audit: auditService
})
```

Keep connection pools/process-wide clients outside the per-request locals factory when the vendor library is designed to be shared; put only the request-specific facade/context in `locals`.

Secrets for external services should be read on the server boundary with explicit validation. Browser bundles must never receive server credentials.

This separation keeps the server package infrastructure-focused and avoids coupling the VX framework to one persistence stack.
