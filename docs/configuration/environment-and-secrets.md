# Environment values and secrets

The current `VXConfig` does not expose a generic top-level `env` bag or an automatic secret-loading API. Treat this as an intentional boundary: public project configuration should describe policy and references, not embed secret material.

## Subsystem-specific environment references

Controlled remote Design System acquisition can reference an environment variable by name, for example through a bearer/header credential configuration or Figma credential environment name. The acquisition layer reads the secret at its own boundary.

## Plugin sandbox

The process sandbox does not receive arbitrary host environment access. Its exposed environment is deliberately bounded; the current sandbox publishes `NODE_ENV` rather than the full process environment.

## Preview

For a Node production preview, Core spawns the generated server with inherited environment plus explicit `NODE_ENV=production`, `HOST`, and `PORT` derived from preview options.

## Recommendation

Keep secrets out of `vx.config.ts`, source control, generated manifests, and browser-visible configuration. Use the dedicated credential/environment mechanism of the subsystem that owns the secret, and use deployment-platform secret storage for production values.
