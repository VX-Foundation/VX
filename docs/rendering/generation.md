# Materialization and generation

Generation is distinct from execution and cache.

## Dynamic

```json
{
  "generation": { "mode": "dynamic" }
}
```

The route is materialized on request. By compatibility default, complete-route cache strategy is `none` unless an explicit cache policy is provided.

## Static

```json
{
  "render": "static",
  "generation": { "mode": "static" }
}
```

The route is materialized at build/deployment generation time. Without an explicit cache policy, Render Fabric derives an `immutable` public cache policy for compatibility.

## Incremental

```json
{
  "render": "static",
  "generation": {
    "mode": "incremental",
    "revalidateSeconds": 60
  }
}
```

`revalidateSeconds` is required for the 0.x compatibility contract and becomes the default `freshSeconds` of a derived `ttl` route cache policy. New Render Fabric work should treat generation and cache freshness as separate concepts.

## Dynamic parameter entries

A generated route with parameters must provide exact typed entries:

```json
{
  "generation": {
    "mode": "static",
    "entries": [
      { "id": 1 },
      { "id": 2 }
    ]
  }
}
```

The route scanner validates entry shape and parameter types before generation.
