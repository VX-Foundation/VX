# Rendering recipes

## Documentation page with no client runtime

```json
{
  "render": "static",
  "hydration": "none",
  "generation": { "mode": "static" }
}
```

Use when the page has no client interaction and can be generated.

## Product page with interactive purchase controls

```json
{
  "render": "server",
  "hydration": "islands",
  "streaming": "blocking",
  "generation": { "mode": "dynamic" }
}
```

Static product description remains server DOM; interactive compiled components are island boundaries.

## Server dashboard with full client ownership

```json
{
  "render": "server",
  "hydration": "full",
  "streaming": "blocking",
  "generation": { "mode": "dynamic" },
  "cache": { "strategy": "none" }
}
```

Use when the server should produce first HTML but the complete branch needs browser behavior.

## Streamed dynamic catalog

```json
{
  "render": "server",
  "hydration": "islands",
  "streaming": "stream",
  "generation": { "mode": "dynamic" },
  "cache": { "strategy": "none" }
}
```

Use only when queries/fragments actually create deferred boundaries. Add fragment cache policies to expensive component-owned subtrees rather than enabling complete-route cache.
