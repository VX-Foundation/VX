# Typed server environment

`readServerEnvironment()` provides explicit schema-based parsing of server environment values.

```ts
const config = readServerEnvironment({
  PORT: { parse: env.integer({ min: 1, max: 65535 }), default: 4000 },
  MODE: { parse: env.enum(['dev', 'prod'] as const) },
  DATABASE_URL: { parse: env.url(), secret: true }
});
```

Built-in parsers are `env.string`, `env.integer`, `env.boolean`, `env.url`, and `env.enum`.

Missing/invalid values are accumulated and thrown as an `AggregateError`.

The `secret` field exists in `EnvironmentField`, but the current reader does not automatically redact/log/manage secrets based on that marker; do not document or rely on it as a secret vault. The function defaults to `process.env`, so it belongs on the server boundary only.
