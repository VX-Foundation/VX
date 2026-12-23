# Router security

Routing security is enforced at multiple boundaries.

- Route configuration is JSON-only and rejects unknown fields.
- Scanner traversal canonicalizes directories and detects symbolic-link cycles.
- Typed path/search decoding rejects malformed UUID, slug, integer, number, boolean, and percent-encoding inputs.
- Same-origin client navigation does not take over external, download, alternate-target, or explicitly ignored links.
- Navigation is abortable; stale loaders/middleware cannot commit after cancellation.
- Server applications normalize base paths, reject unsupported methods, apply security headers, and integrate CSRF/action/form authorization contracts.
- Not-found documents are forced noindex.

Middleware is not a substitute for authorization at data/action boundaries. A protected endpoint or server action must enforce authorization on the server even if navigation middleware also redirects unauthenticated users.


## PWA offline boundary

The optional PWA P5 offline layer uses Router metadata as a **build-time proof**, not as permission to cache every route response. Its configured fallback must be an exact public page route. Visited documents are persisted only when optional document caching is enabled and the actual HTML response explicitly authorizes public caching; query-string, cross-origin, authorized/range, private, redirect, and mutation traffic is not persisted by P5. Forms/actions are never replayed by this navigation layer.
