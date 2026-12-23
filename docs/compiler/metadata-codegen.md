# Metadata code generation

When a module has `#meta`, client and server modules expose a `resolveMetadata` function generated from the metadata entries.

The TypeScript checking pass separately validates each meta expression against the corresponding `SEOMetadata` field type. During lowering, the metadata emitter creates an object expression from the source entries and evaluates it in the same component declaration context needed by the page/layout.

On the server, metadata setup uses request-scoped component context and disposal. On the client, navigation metadata resolution can update the document head through the Router metadata runtime.

The compiler only produces metadata resolvers; precedence, title templates, robots/noindex behavior, canonicalization, and final head rendering are owned by the SEO/Router layers documented under `/project/seo`.
