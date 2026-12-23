# Create a Routed Application

Run `vx create my-app --template starter` (or the equivalent `vx new` command), install dependencies with the package manager selected for the project, then run `vx doctor`, `vx check src`, and `vx dev`.

Add `src/pages/reports/page.vx` for `/reports`. Use `layout.vx` for shared navigation and inherited `#meta` defaults. Put the report title and description in the page's own `#meta` region, keep rendering policy in `route.json`, then verify with `vx inspect` and `vx build`.
