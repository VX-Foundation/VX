# Hydration overview

Hydration reconnects compiled client behavior to server-produced DOM. VX does not identify nodes by fragile DOM position alone: server code emits source markers and client code claims them through a `HydrationRegistry`.

## Modes

| Mode | Server HTML | `__VX_STATE__` | Client entry | Client ownership |
| --- | --- | --- | --- | --- |
| `full` | yes for server/static routes | yes | yes | complete route branch |
| `islands` | yes | yes | yes | top-level interactive islands |
| `none` | yes | no | no | none |

For `render: "client"`, the server uses effective `full` ownership because there is no route HTML to preserve as server-only output.

## Markers

Server/client compilation coordinates through:

- `data-vx-source` on compiler-owned elements;
- `vx:text:<id>` comment markers;
- structural markers for `if`, `when`, and collections;
- island ranges `vx:island:<id>:start/end`;
- stream ranges `vx:stream:<id>:start/end`;
- resumable ranges for low-level runtime APIs.

Hydration diagnostics are generated when the expected tag, namespace, text, marker, or ownership shape differs from the server DOM.
