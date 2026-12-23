# `vx dev`

`vx dev [root]` starts the development server by calling `@vx-foundation/core`'s `dev(root)`.

```bash
vx dev
vx dev ./apps/store
```

The optional root defaults to the current working directory.

The CLI itself exposes no `--port`, `--host`, or `--https` flags for `dev`. Development server policy is expected to come from `vx.config.ts`.

## Current host limitation

`server.port`, `server.strictPort`, and `server.https` are forwarded by Core today. `server.host` exists in the public configuration and survives config normalization, but current Core `dev()` does not forward it into `startDevServer()` and `DevServerOptions` has no `host` field.

Therefore the CLI manual does not claim that `server.host` currently changes `vx dev` binding.

See the Configuration and Rendering manuals for dev-server configuration, HMR, Visual CSS delivery, routing, and Render Fabric DevTools.
