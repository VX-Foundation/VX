# Rendering production checklist

Before shipping:

- [ ] Choose `client`, `server`, or `static` based on initial execution ownership, not habit.
- [ ] Keep generation separate from cache freshness/reuse.
- [ ] Use the smallest correct hydration mode.
- [ ] Confirm `hydration: none` pages do not depend on browser-only behavior.
- [ ] If streaming, confirm real deferred boundaries exist and the adapter supports streaming.
- [ ] Keep complete-route cache disabled for streamed routes.
- [ ] Confirm generated dynamic routes have validated `generation.entries`.
- [ ] Confirm the selected adapter passes capability analysis for ISR/background/shared cache requirements.
- [ ] Verify compiled Visual/static CSS is linked in SSR/static output before hydration.
- [ ] Verify SEO metadata, title, favicon, resource hints, and security headers in the actual HTML response.
- [ ] Test hydration diagnostics in development and avoid server/client nondeterminism.
- [ ] Keep serialized state within safe limits and free of secrets.
- [ ] Test query dehydration/reuse and avoid immediate duplicate fetches.
- [ ] Test form/CSRF routes without complete-route caching.
- [ ] Test route and fragment invalidation when cached output depends on mutable data.
- [ ] Test streaming abort/cancellation and server cleanup.
- [ ] Inspect `vx.capabilities.json` and Render Fabric diagnostics before deployment.
- [ ] Treat resumable boundaries and non-`load` island strategies as low-level runtime capabilities until declarative compiler/router support exists.
