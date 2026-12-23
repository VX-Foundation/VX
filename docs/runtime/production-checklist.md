# Runtime production checklist

- Prefer `.vx` declarations over low-level runtime calls for normal application behavior.
- Dispose every low-level effect, query resource, runtime context, component instance, store registry, owner, event listener, and transition you create.
- Use managed effects/AbortSignal for asynchronous work that can be superseded.
- Keep `flushSync()` exceptional; do not defeat cooperative scheduling in ordinary updates.
- Review QueryPolicy values, especially retry/network/focus/interval behavior.
- Provide real persistence infrastructure when `persist` is required across reloads.
- Provide a durable ActionQueue when offline mutations must survive connectivity loss.
- Do not treat session/application store lifetime as distributed persistence by itself.
- Validate server serialization payload sizes and supported value types.
- Keep server runtime/request context request-scoped.
- Monitor hydration diagnostics and do not mutate SSR DOM before hydration unless the integration is explicitly tolerated.
- Respect reduced-motion behavior for transitions.
- Use URL security helpers or compiler/widget contracts at unsafe DOM boundaries.
- Keep DevTools observational and never place secrets in diagnostic payloads.
- Run leak checks and Runtime tests in release CI for custom low-level integrations.
