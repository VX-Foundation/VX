# Deployment adapters

`adapter` selects the deployment contract used to choose default build targets and emit deployment output.

```ts
export default defineConfig({
  adapter: 'node'
});
```

It may also be an object:

```ts
export default defineConfig({
  adapter: {
    name: 'node',
    options: {}
  }
});
```

## Official adapter names

The current public type includes:

- `node`
- `node-standalone`
- `docker`
- `static`
- `cloudflare-workers`
- `cloudflare-pages`
- `vercel`
- `netlify`
- `aws-lambda`
- `serverless`
- `generic-serverless`
- `bun`
- `deno`
- `edge`
- `edge-runtime`

`AdapterName` is open to custom string identities as well.

## Adapter-selected default targets

When `build.targets` is omitted, the bundler chooses defaults from the normalized adapter. Node-like adapters normally select `browser + server`; edge adapters select `browser + edge`; the static adapter selects `browser + server + static`.

## Capability validation

The bundler validates configured targets against the selected official adapter's declared capabilities. A custom adapter supplied by a trusted plugin can provide an adapter module through orchestration; such a registered adapter overrides the top-level adapter when Core builds the application.

## Adapter options

`adapter.options` is deliberately an open read-only record. Official or custom adapters own the meaning of their options; the generic build validator only requires an object and recognizes `options.module` as a non-empty string when present for custom adapter wiring.


## PWA production header contract

When a browser build contains VX PWA output, the bundler emits `client/vx.pwa-deployment.json`. Official adapters consume this P13 contract instead of defining independent PWA cache rules.

The protected policies are: `/vx-service-worker.js` → `Cache-Control: no-cache`; `/manifest.webmanifest` → `public, max-age=0, must-revalidate`; VX PWA/security metadata → `no-cache`; revisioned `/assets/*` → `public, max-age=31536000, immutable`. Node additionally applies revalidation to other static output.

Vercel translates the contract to Build Output header routes. Netlify and Cloudflare Workers/Pages emit guarded `_headers` in the deployed static directory. Static emits portable `_headers` for hosts that support that convention. If an existing portable Cache-Control rule can overlap a protected PWA resource, the adapter fails with `VX_PWA_DEPLOYMENT_CUSTOM_CACHE_CONTROL_CONFLICT`.

A custom adapter can consume `BuildResult.pwaDeployment` or `client/vx.pwa-deployment.json`. It must still validate the actual public deployment because a CDN/reverse proxy can alter headers after the adapter runs.
