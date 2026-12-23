# Static and incremental generation

`generation.mode` supports `dynamic`, `static`, and `incremental`.

```json
{
  "render": "static",
  "generation": {
    "mode": "static",
    "entries": [
      { "slug": "getting-started" },
      { "slug": "routing" }
    ]
  }
}
```

Dynamic routes using static or incremental generation require explicit `entries`. Every entry must contain the required route parameters, may not contain unknown parameters, and must satisfy the typed segment contract.

Incremental generation requires a positive `revalidateSeconds`. `revalidateSeconds` is a compatibility field retained in generation policy while cache freshness is separately modeled by Render Fabric cache policy.

`generateStaticEntries()` skips dynamic-generation routes, redirect-only routes, and records without pages.
