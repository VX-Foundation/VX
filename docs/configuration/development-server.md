# Development server configuration

The `server` object controls values Core resolves for the development server.

```ts
export default defineConfig({
  server: {
    port: 4000,
    strictPort: false,
    https: false
  }
});
```

## Fields

- `port?: number` — resolved default: `4000`.
- `strictPort?: boolean` — resolved default: `false`; Vite may choose another port when false.
- `host?: string | boolean` — part of the public `ServerConfig` and preserved by `loadConfig()`.
- `https?: boolean` — resolved default: `false`; when true, the dev server installs the basic SSL Vite plugin.

## Current `host` limitation

In the current framework, `server.host` is preserved in the resolved configuration but `@vx-foundation/core`'s `dev()` does **not yet forward it** to `startDevServer()`, and `DevServerOptions` currently has no `host` field. Therefore configuring `server.host` does not currently change the host binding of `vx dev`.

This is documented as an implementation limit, not as supported runtime behavior.

## `vx preview` is separate

Preview does not consume `server.port`, `server.host`, `strictPort`, or `https`. The CLI exposes independent options:

```bash
vx preview --host 127.0.0.1 --port 4173
```

Preview defaults to `127.0.0.1:4173`. If the build contains a Node server entry it spawns that entry with `HOST` and `PORT`; otherwise it serves the generated client directory with the built-in static preview server.

## Development request behavior

The VX dev server is route-aware and handles SSR documents, endpoints, actions, `robots.txt`, and `sitemap.xml` while delegating Vite/module requests and static assets appropriately.
