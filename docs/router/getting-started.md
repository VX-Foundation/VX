# Getting started with routing

A VX application routes from `src/pages`. The smallest application is:

```text
src/pages/
└─ page.vx
```

`page.vx` maps to `/`. Add a directory to add a segment:

```text
src/pages/
├─ page.vx                 /
└─ reports/
   └─ page.vx              /reports
```

A route page is a normal `.vx` module. Metadata belongs in `#meta`; route execution policy belongs in JSON next to the page.

```vx
#meta
  title: "Reports"
  description: "Operational reports"
#end meta

#view
  Title("Reports")
#end view
```

```json
{
  "render": "server",
  "hydration": "islands",
  "preload": "intent"
}
```

Save the JSON as `src/pages/reports/route.json` to make it inherited by that directory, or `page.route.json` to make it page-specific.

The default route policy is `render: client`, `preload: intent`, `hydration: islands`, `streaming: blocking`, dynamic generation, scroll/focus preservation enabled, state preservation disabled, trailing slashes removed, case-sensitive matching enabled, route announcements enabled, and view transitions disabled.
