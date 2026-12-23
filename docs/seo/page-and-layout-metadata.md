# Page and layout metadata

VX colocates route metadata in the compiler-owned `#meta` region of `.vx` modules. The parser restricts fields to the public `SEOMetadata` route surface, and VX TypeScript analysis (`vx check`/compiler TS checking) validates each metadata expression against that field's type. The same metadata is route-aware, available to server rendering, and updateable during client navigation.

## Basic page metadata

```vx
#meta
  title: "Account settings"
  description: "Manage profile, security, and notification settings."
#end meta
```

## Metadata in layouts

A layout's metadata is inherited by descendant routes.

Root layout:

```vx
#meta
  titleTemplate: "{title} · Example"
  language: "en"
  openGraph: {"siteName":"Example","type":"website"}
#end meta
```

Nested store layout:

```vx
#meta
  titleTemplate: "{title} · Store · Example"
  openGraph: {"type":"product"}
#end meta
```

Product page:

```vx
#meta
  title: "Keyboard"
  description: "Compact mechanical keyboard."
#end meta
```

## Precedence

The router merges metadata from least specific to most specific:

```text
application SEO defaults
< root layout
< nested layout
< page
```

A more specific scalar field replaces the inherited scalar.

## Nested merge rules

### Open Graph

`openGraph` objects are merged by property. If the child explicitly provides `openGraph.images`, that image array replaces the inherited array.

### Twitter

`twitter` objects are merged by property. If the child explicitly provides `twitter.images`, that array replaces the inherited array.

### Alternate languages

If a child supplies `alternates`, it replaces the inherited alternate-language list. Otherwise the parent list is preserved.

### Structured data

A child `structuredData` value replaces inherited structured data. If the child does not provide it, the parent's value remains.

### Custom metadata

`custom` objects are merged by meta name. Child values replace parent values with the same key.

## Static and dynamic metadata expressions

The compiler can extract JSON-literal metadata during route scanning. Expressions that cannot be statically evaluated remain for the compiled module's runtime metadata resolver.

Example using data available to the metadata context:

```vx
#meta
  title: product.name
  description: product.summary
  structuredData: product.schema
#end meta
```

Use deterministic values. SSR and client navigation should resolve the same metadata for the same route state.

## Supported route metadata fields

A route `#meta` block supports:

- `title`
- `titleTemplate`
- `description`
- `language`
- `robots`
- `canonical`
- `image`
- `index`
- `type`
- `siteName`
- `locale`
- `twitterCard`
- `alternates`
- `openGraph`
- `twitter`
- `structuredData`
- `custom`

Application-only policy fields such as `enabled`, `indexing`, `siteUrl`, `canonicalUrls`, `robotsPolicy`, `robotsTxt`, `sitemap`, and `verification` belong in `vx.config.ts`, not route `#meta`.

## Page-local `index: false`

```vx
#meta
  title: "Invite preview"
  index: false
#end meta
```

This route remains renderable and keeps its document metadata, but the SEO resolver forces the private robots directive for it. It is also excluded from the router-generated sitemap when the noindex state is statically visible to sitemap generation.

## Do not duplicate head ownership

Avoid manually generating a second `<title>`, canonical link, or route-owned Open Graph set outside the VX metadata contract. Duplicate ownership can create contradictory metadata across SSR and navigation.
