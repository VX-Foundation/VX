# Dynamic segments

VX supports required parameters, typed parameters, catch-all parameters, and optional catch-all parameters.

```text
[id]               required string
[id.integer]       required integer
[id.number]        required finite number
[id.boolean]       required boolean
[id.uuid]          required UUID
[id.slug]          required slug
[...path]          required catch-all path
[[...path]]        optional catch-all path
```

The parameter kinds implemented by the router are `string`, `integer`, `number`, `boolean`, `uuid`, `slug`, and `path`.

Dynamic segment names must be valid identifiers. `route` and `search` are reserved parameter names. A route cannot declare the same parameter name twice.

Static routes outrank parameter routes, and parameter routes outrank catch-all routes. Optional catch-all routes are considered only when their empty form is valid.

The grammar forms are exactly `[name]`, `[name.kind]`, `[...name]`, and `[[...name]]`.
