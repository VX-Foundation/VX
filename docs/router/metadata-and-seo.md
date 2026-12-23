# Route metadata and SEO

Routes inherit metadata from layouts, route JSON, and page `#meta`. The router uses the same `SEOMetadata` contract as the VX SEO subsystem.

```vx
#meta
  title: "Product"
  description: "Product details"
#end meta
```

`RouteMetadata` includes title/template, description, language, robots, canonical, image, index, Open Graph, Twitter, alternates, structured data, custom metadata, and the concise aliases implemented by SEO.

Static metadata contributes to the application graph. Dynamic metadata is resolved by compiled page/layout modules at runtime.

On client navigation `applyRouteMetadata()` updates the document head. On server rendering `renderRouteMetadata()` participates in document generation. Global SEO configuration still controls site-level defaults and search visibility; route metadata does not bypass `seo.enabled: false` or global indexing restrictions.
