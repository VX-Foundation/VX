# Forms, actions, and request-bound rendering

Rendering is request-scoped when server forms, actions, sessions, CSRF, or flash state are involved.

## Server forms

Routes containing server forms must use dynamic generation. Static/incremental generation is rejected because each browser may require request-bound CSRF state.

When a CSRF secret is configured, server rendering can emit:

```html
<meta name="vx-csrf" content="...">
```

and form state is serialized into the hydration payload when hydration is enabled.

Complete-route cache is bypassed for routes with server forms and for responses carrying form flash state.

## Actions

Server actions execute through request-scoped runtime ownership and can invalidate query/tags. The Render Fabric invalidation coordinator propagates successful invalidations through query → fragment → route → navigation payload dependencies.

## Privacy

Public route cache is bypassed when a server session is resolved. The default public cache-key path also refuses requests carrying `Authorization` or `Cookie` unless the application provides a safe explicit partitioning strategy.
