# Typed search parameters

A route can define a search contract in route JSON.

```json
{
  "search": [
    { "name": "page", "kind": "integer", "required": false, "repeat": false, "defaultValue": 1 },
    { "name": "tag", "kind": "slug", "required": false, "repeat": true }
  ]
}
```

Supported kinds are `string`, `integer`, `number`, `boolean`, `uuid`, and `slug`. `path` is not a search kind.

Required search parameters cannot define defaults. Repeated parameters cannot define scalar defaults. Duplicate declarations are rejected.

`decodeRouteSearch()` validates known values and returns typed values. Unknown query parameters are preserved instead of discarded. When no search contract exists, all query entries are exposed as strings.
