# Build targets

VX exposes five build targets:

```text
browser
server
edge
static
library
```

Targets are deduplicated during normalization.

## Rules

- At least one target is required.
- `static` requires both `browser` and `server` because static generation executes the compiled server renderer and writes documents into the client tree.
- `library` is exclusive and cannot be combined with application targets.
- For official adapters, every application target must be supported by the selected adapter capability record.
- A custom adapter module bypasses the official target capability lookup during target validation; its deployment result is still validated after execution.

## Adapter-derived defaults

Examples:

```text
node / docker / vercel / netlify / aws-lambda / bun
→ browser + server

cloudflare-workers / cloudflare-pages / deno / edge
→ browser + edge

static
→ browser + server + static
```

Aliases such as `node-standalone`, `generic-serverless`, and `edge-runtime` normalize to their canonical adapter names before capability checks.
