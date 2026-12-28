# Framework contract and documentation fidelity

This chapter defines what the SEO manual is allowed to claim. The documentation is versioned with the framework source and is verified against the public types, resolver behavior, router metadata renderer, route metadata compiler contract, and generated search documents.

## Sources of truth

The current SEO behavior comes from these framework surfaces:

- `packages/types/src/seo.ts` — public `SEOConfig`, `SEOMetadata`, Open Graph, Twitter, robots, sitemap, verification, and alternate-language types;
- `packages/core/src/config.ts` — `vx.config.ts` resolution, including top-level `site` → `seo.siteUrl` fallback;
- `packages/router/src/seo.ts` — config normalization, metadata resolution, robots directives, `X-Robots-Tag`, `robots.txt`, and sitemap XML;
- `packages/router/src/metadata-merge.ts` — layout/page inheritance and nested metadata merge rules;
- `packages/router/src/runtime/metadata.ts` — `<title>`, description, canonical, alternates, Open Graph, Twitter, JSON-LD, custom metadata, and client-navigation updates;
- `packages/router/src/runtime/server.ts` — SSR integration, search-engine headers, `robots.txt`, sitemap routes, and sitemap route eligibility;
- `packages/language/src/meta-parser.ts` — fields accepted in `#meta`;
- `packages/compiler/src/typecheck/virtual-ts.ts` — per-field TypeScript checking of `#meta` expressions when compiler TypeScript analysis is enabled.

A statement in this manual must correspond to one or more of those surfaces or to an executable regression test covering the behavior.

## Application defaults are real `SEOMetadata`

`SEOConfig` extends `SEOMetadata`. The resolver therefore supports the complete metadata surface as application defaults, not only title and description.

The following application-level values are resolved and inherited by routes:

- `title`
- `titleTemplate`
- `description`
- `language`
- `robots`
- `canonical`
- `image`
- `alternates`
- `openGraph`
- `twitter`
- `structuredData`
- `custom`
- global `index`
- `type`
- `siteName`
- `locale`
- `twitterCard`

Application-only search-policy fields remain `enabled`, `indexing`, `siteUrl`, `canonicalUrls`, `robotsPolicy`, `robotsTxt`, `sitemap`, and `verification`.

## Exact precedence

The effective route metadata is assembled in two stages.

First, the router merges route scopes from least to most specific:

```text
route policy/static metadata
        ↓
root layout
        ↓
nested layout(s)
        ↓
page
```

Then the SEO resolver applies application defaults below that route metadata:

```text
SEOConfig / application metadata defaults
        ↓
merged route/layout/page metadata
        ↓
indexing policy enforcement
        ↓
resolved metadata
```

For ordinary scalar metadata, the more specific route value wins.

For Open Graph and Twitter objects, nested objects merge. If a child explicitly supplies an image array, that child array replaces the inherited image array.

For `alternates`, a child-provided list replaces the inherited list. `structuredData` is replaced when the child provides it. `custom` maps merge by meta name.

Concise aliases are applied after the nested object at the same scope:

```text
type        → openGraph.type
siteName    → openGraph.siteName
locale      → openGraph.locale
twitterCard → twitter.card
```

Therefore a same-scope alias wins over the corresponding same-scope nested property. A more specific route scope still wins over application defaults.

## Canonical precedence

Canonical resolution follows this order:

1. explicit route/layout/page `canonical`;
2. application `seo.canonical`;
3. automatically generated current-path canonical when `canonicalUrls` is true and a current URL is available;
4. no canonical value when none of the above applies.

URL-bearing canonical values are resolved against `seo.siteUrl` when configured, otherwise against the current request/navigation origin when available.

## Robots precedence

For an indexable application and route, robots resolution follows this order:

1. explicit route/layout/page `robots`;
2. application `seo.robots`;
3. generated string from `seo.robotsPolicy`;
4. no robots tag when no robots instruction exists.

That order cannot bypass a private policy. `seo.enabled:false`, effective global indexing false, or route `index:false` forces `PRIVATE_ROBOTS_DIRECTIVE` regardless of explicit `robots` strings.

## Title and search visibility are separate

Disabling indexing does not remove document identity metadata. `seo:false` and `seo.enabled:false` force non-indexable search metadata, but page/layout/application `title`, `titleTemplate`, `description`, and language can still render normally.

The router renderer, not `resolveSEOMetadata`, performs these output fallbacks when tags are materialized:

- `og:title` falls back to the resolved document title;
- `og:description` falls back to document description;
- `og:url` falls back to canonical;
- `twitter:title` falls back to the resolved document title;
- `twitter:description` falls back to document description.

`image` is used as an Open Graph image fallback when `openGraph.images` is absent. Twitter images are independent and come from `twitter.images`.

## `site` has a precise current meaning

`VXConfig.site` is a core production-origin field. In the current implementation, `packages/core/src/config.ts` maps it into `seo.siteUrl` when `seo.siteUrl` is not explicitly configured.

This SEO manual does not claim that assets, PWA, or adapters consume `site` merely because the field exists. Those subsystems must document their own use of `site` if and when they implement one.

## `#meta` parsing and type checking

The language parser accepts only the route metadata fields listed in `SEOMetadata`. Unknown and duplicate fields are rejected by the parser.

When VX compiler TypeScript analysis is enabled — including the type-analysis path used by `vx check` — every metadata expression is assigned to the exact field type in the virtual TypeScript program. Examples:

```vx
#meta
  title: "Settings"
  index: false
  twitterCard: "summary_large_image"
#end meta
```

are valid, while mismatches such as a numeric `title`, string `index`, unsupported Twitter card literal, or malformed typed Open Graph object produce TypeScript diagnostics.

Dynamic expressions are allowed when their inferred type is compatible with the field.

## Search documents and private applications

When effective indexing is disabled:

- route metadata is forced to `PRIVATE_ROBOTS_DIRECTIVE`;
- `searchEngineHeaders()` emits the same value through `x-robots-tag`;
- sitemap output is disabled;
- generated `robots.txt`, when enabled, remains crawlable with `Allow: /` so compliant crawlers can fetch pages and observe `noindex`.

`noindex` is not authentication or authorization. A public URL remains accessible unless the application separately protects it.

## Sitemap route eligibility

The router generates sitemap candidates from routable pages. Static routes are included directly; dynamic routes use configured generation entries. Redirect-only/non-page routes are excluded. Before inclusion, the router resolves statically available route metadata and skips a route whose resolved robots directives contain `noindex`.

Dynamic metadata that is not available in the route's static metadata cannot retroactively remove an already generated sitemap candidate. Use statically visible route policy/metadata or sitemap exclusions for deterministic build-time exclusion.

## Runtime versus static hosting

SSR responses can carry both HTML robots metadata and `X-Robots-Tag` because the VX server controls the HTTP response.

Static HTML contains the rendered `<head>` metadata. If a CDN or static host serves that output directly, HTTP headers such as `X-Robots-Tag` depend on that hosting layer; VX cannot emit a runtime response header when its server is not serving the request.

## Fidelity gates

The repository maintains three layers of regression protection:

1. documentation-surface verification: every public SEO type field and public SEO symbol must be documented and every canonical chapter must exist in `apps/docs`;
2. executable SEO runtime contract checks: representative documented precedence, URL resolution, noindex, robots, sitemap, and title-preservation behavior is executed directly against `packages/router/src/seo.ts`;
3. compiler/router unit tests: `#meta` field typing, metadata merge, renderer fallbacks, SSR head output, client navigation, and generated search documents are covered in their owning packages.

A future behavior change must update implementation, tests, and documentation together. If they disagree, the implementation and executable tests define the actual current behavior until the drift is fixed; the release gate should fail rather than silently publish contradictory documentation.
