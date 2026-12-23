# Official Optional Libraries — closure audit

P16–P19 are not Stable merely because structural gates pass.

Stable is fail-closed and requires executable evidence for every scenario declared by P16. Installed/runtime owns dev start, live HMR, production build, source maps, diagnostics, and the security boundary. Real browsers own SPA, SSR, external islands, hydration, lazy hydration, error boundaries, Router navigation, Forms, Render Fabric, and DevTools.

Every installed scenario requires one passing scenario cell per legal application profile. Every browser scenario requires one passing cell per profile and browser engine (Chromium, Firefox, WebKit). Every cell must contain concrete assertions; a generic `status: passed` is not evidence.

The closure audit remains **blocked** while live HMR authority, full ABI/host authority, SSR module confinement, and dedicated browser behaviors remain unresolved.

## Control-plane authority

`ExternalFrameworkAdapter` is mandatory before any external-framework executor can run. VX resolves it only from the registry-declared package-local adapter entrypoint and validates ABI, package identity/version and exact source-extension ownership.

Only after those checks may the bundler resolve the confined Vite executor. `/vite`, `/client` and `/server` are delegated data-plane executors, not independent authorities. They cannot select a framework, expand source ownership or bypass registry/security validation.

## Authoritative HMR evidence

The adapter `hmr` capability is a planning and source-ownership contract; its `accepted` result is **not** release evidence. P16 assigns `dev-hmr` to real-browser evidence. The compatibility suite starts the actual VX development server, mutates the fixture source from `HMR0` to `HMR1`, waits for the browser to observe the update, and for React/Vue/Svelte verifies that component state remains at count `1` after a presentation-only edit.

The Playwright reporter emits a `dev-hmr` scenario cell only after that behavioral test passes. The browser evidence artifact remains `blocked` until every required browser scenario is proven for all four profiles on Chromium, Firefox and WebKit.

## SSR module confinement

External-framework adapters never resolve an SSR `moduleId`. The identifier is retained only for graph identity and diagnostics. The VX host is responsible for resolving a module through its already validated module graph and passes the resulting module namespace into the adapter.

React, Vue and Svelte SSR runtimes therefore have no `import(moduleId)`, filesystem resolution, package resolution, `..` normalization or alias handling. They can only select `exportName` from the namespace supplied by the host. This makes arbitrary module-ID escape impossible at the adapter layer by construction rather than by path-string filtering.
