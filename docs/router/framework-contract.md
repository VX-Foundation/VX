# Router framework contract

The routing documentation is grounded in these implementation sources:

```text
packages/router/src/types.ts
packages/router/src/build/scanner.ts
packages/router/src/build/scanner-analysis.ts
packages/router/src/build/segments.ts
packages/router/src/build/config.ts
packages/router/src/build/static-generation.ts
packages/router/src/runtime/matcher.ts
packages/router/src/runtime/params.ts
packages/router/src/runtime/search.ts
packages/router/src/runtime/lifecycle.ts
packages/router/src/runtime/client.ts
packages/router/src/runtime/client-navigation.ts
packages/router/src/runtime/metadata.ts
packages/router/src/runtime/server.ts
packages/router/src/runtime/server-contract.ts
packages/router/src/runtime/cache.ts
packages/router/src/index.ts
packages/router/src/server.ts
```

Release rule: when a public route convention, policy field, parameter kind, preload/hydration/render/generation/cache value, root/server export, or current runtime limitation changes, the router manual and its fidelity gate must change in the same release.

Current compatibility facts that must not be misdocumented: `page.vx` is canonical while `index.vx` is legacy-compatible; route groups use `(name)`; `style` concerns are outside router policy; forms constrain generation/cache; navigation payload transitions currently exclude server-form routes; and Render Fabric caching is separate from generation.


## Optional PWA offline ownership

`@vx-foundation/pwa` P5 does not replace VX Router. When `offline.fallback` is configured, the bundler receives the finalized Router graph and requires that fallback to match one exact static page route. Dynamic, redirect, missing-page, private-cache, and partitioned-cache routes are rejected. The generated Service Worker may then handle same-origin `GET` navigation failures with that validated fallback, while Router remains the application route owner.
