# Client, SSR, and static comparison

| Concern | `render: client` | `render: server` | `render: static` |
| --- | --- | --- | --- |
| Initial page HTML | no route HTML | server HTML | server HTML materialized for generation |
| Server page module executed initially | no | yes | yes |
| Browser entry | yes | depends on hydration | depends on hydration |
| Full hydration | effective client ownership | supported | supported |
| Islands | not meaningful for initial empty shell | supported | supported |
| No hydration | not the current client path | supported | supported |
| Streaming | rejected | supported with dynamic generation | rejected |
| Static generation | rejected for generated mode | generated mode conflicts with client execution | primary use |
| SEO/head | document metadata still resolved by server/router | server resolved | generated from server renderer |

The best mode is not the one with the most features. It is the one that gives the smallest correct runtime ownership for the route.
