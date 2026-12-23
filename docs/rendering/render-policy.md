# Route rendering policy

The public route rendering fields are defined by `RoutePolicy` in `@vx-foundation/router`.

## `render`

```text
client
server
static
```

`client` means the initial route UI is browser-owned. `server` means the route page and layouts are rendered on the server for each materialization. `static` is server execution intended for generated output.

## `generation.mode`

```text
dynamic
static
incremental
```

Generation answers when route artifacts are materialized. It does not decide whether component code is server- or client-owned.

## `streaming`

```text
blocking
stream
```

Streaming is a server-delivery policy. The route scanner rejects streaming for client execution and generated routes.

## `hydration`

```text
full
islands
none
```

Hydration only matters when server-rendered DOM exists. The server runtime forces effective full client ownership for `render: client` routes.

## Defaults

The current default route policy is:

```json
{
  "render": "client",
  "preload": "intent",
  "hydration": "islands",
  "streaming": "blocking",
  "generation": { "mode": "dynamic", "entries": [] },
  "preserve": { "state": false, "scroll": true, "focus": true },
  "navigation": {
    "trailingSlash": "never",
    "caseSensitive": true,
    "announce": true,
    "viewTransition": false
  }
}
```

Because client rendering takes full browser ownership, the default `hydration: islands` should not be interpreted as an island-rendered default route.
