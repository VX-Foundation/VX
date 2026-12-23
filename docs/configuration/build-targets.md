# Build targets

`BuildTarget` currently supports:

```text
browser
server
edge
static
library
```

Configure targets explicitly when the adapter default is not what the application requires.

```ts
build: {
  targets: ['browser', 'server', 'static']
}
```

## Rules enforced by the bundler

- At least one target is required after normalization.
- `static` requires `browser`.
- `static` requires `server` because generation uses the server renderer.
- `library` cannot be combined with application targets.
- Official adapters reject targets they do not advertise.

## Adapter defaults

Representative current defaults:

- `node`, `node-standalone`, `docker`, `vercel`, `netlify`, `aws-lambda`, `serverless`, `generic-serverless`, `bun` → `browser`, `server`.
- `cloudflare-workers`, `cloudflare-pages`, `deno`, `edge`, `edge-runtime` → `browser`, `edge`.
- `static` → `browser`, `server`, `static`.

Custom adapters fall back to `browser + server` before custom capability handling.

## CLI

```bash
vx build --target browser,server,static
```

The CLI comma-splits the target list and passes it as an override.
