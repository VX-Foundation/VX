# Programmatic navigation

`createApplicationRouter()` returns an `ApplicationRouter` with:

```text
start()
navigate(target, options?)
navigateRoute(route, params?, hrefOptions?, options?)
block(blocker)
preload(target)
dispose()
current
actions
routes
```

`NavigationOptions` supports `replace`, explicit history mode (`push`, `replace`, `pop`, `none`), arbitrary history `state`, and `bypassBlockers`.

Named route navigation uses the route catalog. `RouteReference.build()` and `buildRouteHref()` validate typed path parameters and any declared search contract before constructing the href.

Application hooks include before/after navigation, before/after load, confirmation for blockers, not-found handling, and error handling.

`ApplicationRouterConfig` additionally exposes `root`, `routes`, optional `runtime`, browser `window`/`document` injection for testing, `maxPreservedRoutes`, `basePath`, `adoptServerDocument`, optional server navigation payload transport, global `seo`, navigation/load hooks, `confirmNavigation`, `onNotFound`, and `onError`.

The lifecycle hooks are `onBeforeNavigate`, `onAfterNavigate`, `onBeforeLoad`, `onAfterLoad`, `confirmNavigation`, `onNotFound`, and `onError`.
