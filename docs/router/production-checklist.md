# Router production checklist

- [ ] Every public page lives under `src/pages` and uses canonical `page.vx` unless compatibility requires a flat/legacy form.
- [ ] Dynamic segment props match route parameter types.
- [ ] Search contracts are declared for values that need validation or typed decoding.
- [ ] Layouts declare and render the required route outlet.
- [ ] Render, hydration, streaming, generation, and cache policies form a valid combination.
- [ ] Dynamic generated routes provide complete typed `generation.entries`.
- [ ] Server forms stay on dynamic, non-full-route-cached routes.
- [ ] Middleware is not relied upon as the only authorization control.
- [ ] Loading/error/not-found boundaries exist at appropriate ownership levels.
- [ ] Route metadata produces correct titles, canonical URLs, robots behavior, and social metadata.
- [ ] Preload policy is appropriate for route size and traffic patterns.
- [ ] Scroll/focus/state preservation is tested with browser back/forward.
- [ ] External/download/alternate-target links retain native browser behavior.
- [ ] Base path and trailing-slash policy are tested in the target deployment.
- [ ] Cache tags/vary dimensions are bounded and safe for the selected scope.
- [ ] Render Fabric invalidation and shared-cache lease behavior are tested when deploying multiple instances.
- [ ] `vx check`, production build, SSR/static smoke tests, and client-navigation tests pass before release.
