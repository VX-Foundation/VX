# Route-level code splitting

The Router generates dynamic loaders for route-owned modules. A route record can contain functions equivalent to:

```ts
loadPage: () => import('./page.vx'),
loadLayouts: [() => import('./layout.vx')],
loadLoaders: [() => import('./loader.ts')],
loadMiddleware: [() => import('./middleware.ts')],
loadLoading: () => import('./loading.vx'),
loadError: () => import('./error.vx'),
loadNotFound: () => import('./not-found.vx')
```

Those dynamic imports give Rollup the opportunity to split route JavaScript.

## CSS is different

Production browser builds currently set `cssCodeSplit: false`, so route-specific Visual/static CSS is consolidated into the application stylesheet even when route JavaScript is split. This is a deliberate SSR/static correctness tradeoff in the current implementation.

## Preloading

Runtime Router preload policies (`none`, `intent`, `visible`, `eager`) decide when route loaders are invoked in the browser. They are separate from Rollup's chunk creation policy and from asset `preload/prefetch` manifests.
