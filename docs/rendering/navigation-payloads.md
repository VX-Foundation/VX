# Navigation payload rendering

Client navigation can optionally reuse server route work without downloading a full document through the `/_vx/navigation` transport.

A navigation payload can contain:

- route loader data;
- dehydrated query state;
- fragment identities/tags;
- serializable middleware outcomes.

The client router tries the configured navigation payload transport during preload/navigation. If a payload is returned, it hydrates the browser `QueryClient` and uses the supplied data. Otherwise it executes the existing client route pipeline.

Navigation payloads have their own Render Fabric cache and dependency node. Invalidation can therefore keep client transition data aligned with route/fragment output.

This transport remains policy-sensitive; server forms and other request-bound behavior may require fallback to the normal path instead of pretending the payload is universally safe.
