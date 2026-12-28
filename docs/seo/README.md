# VX SEO system

VX SEO is the framework-owned document metadata and search-visibility system. It resolves application defaults, inherited layout metadata, page metadata, search-engine policy, social metadata, structured data, canonical URLs, alternate languages, robots directives, sitemap output, verification tokens, and client-navigation head updates through one contract.

## Read this manual in order

1. [Installation and package usage](./installation-and-package-usage.md) — understand what is built in, what a generated project receives, package-manager neutrality, and when to import `@vx-foundation/seo` directly.
2. [Getting started](./getting-started.md) — configure a public site and add page metadata.
3. [Configuration model](./configuration.md) — understand `SEOConfig`, defaults, URL resolution, and validation.
4. [Page and layout metadata](./page-and-layout-metadata.md) — use `#meta`, inheritance, dynamic values, and precedence.
5. [Titles, descriptions, and language](./titles-descriptions-language.md) — control document identity without coupling it to indexing.
6. [Canonical URLs and alternate languages](./canonical-and-alternates.md) — canonicalization and hreflang-style alternate links.
7. [Open Graph and Twitter](./social-metadata.md) — social previews and social images.
8. [Structured data, verification, and custom metadata](./structured-data-verification-custom.md) — JSON-LD and extra `<meta>` entries.
9. [Indexing, robots, and noindex](./indexing-and-robots.md) — public/private policy, per-route exclusion, `robots.txt`, and `X-Robots-Tag`.
10. [Sitemap](./sitemap.md) — sitemap activation, route eligibility, exclusions, and generated output.
11. [SSR, static output, hydration, and navigation](./rendering-and-runtime.md) — where metadata is materialized and how it stays current.
12. [Private applications](./private-applications.md) — dashboards, admin tools, authenticated apps, and what SEO controls do not secure.
13. [Production workflow and troubleshooting](./production-and-troubleshooting.md) — verification steps, debugging, deployment checks, and common mistakes.
14. [Complete API reference](./api-reference.md) — every `SEOConfig`, `SEOMetadata`, robots, sitemap, verification, Open Graph, Twitter, alternate-language, and sitemap-entry field.
15. [Framework contract and documentation fidelity](./framework-contract.md) — exact implementation sources, precedence, guarantees, caveats, and release gates that keep this manual faithful to the code.
16. [Recipes](./recipes.md) — complete configurations for common application types.

## Mental model

The final document metadata is resolved in layers:

```text
vx.config.ts SEO defaults
        ↓
root layout #meta
        ↓
nested layout #meta
        ↓
page #meta
        ↓
SEO resolver
        ↓
search policy enforcement
        ↓
document renderer
        ↓
<title>, <meta>, <link>, JSON-LD, response headers
```

The most specific route metadata wins for scalar fields. Nested Open Graph and Twitter objects are merged. Child arrays replace inherited arrays when explicitly provided. `structuredData` is inherited until a child explicitly provides a replacement. `custom` metadata is merged by meta name.

## Four separate responsibilities

Do not treat every SEO option as the same kind of feature.

### Document identity

- `title`
- `titleTemplate`
- `description`
- `language`

These remain useful even when search indexing is disabled.

### Search identity

- `siteUrl`
- `canonical`
- `canonicalUrls`
- `alternates`

These tell crawlers which public URL represents the document and which language variants exist.

### Discovery and search visibility

- `enabled`
- `indexing` / global `index`
- route `index`
- `robots`
- `robotsPolicy`
- `robotsTxt`
- `sitemap`

These control search-engine instructions. They do not authenticate or hide a public URL.

### Sharing and machine-readable metadata

- `image`
- `openGraph`
- `twitter`
- `type`, `siteName`, `locale`, `twitterCard`
- `structuredData`
- `verification`
- `custom`

## Recommended first configuration

For a public application, start with a stable production origin and a clean document fallback:

```ts
import { defineConfig } from '@vx-foundation/core';

export default defineConfig({
  seo: {
    siteUrl: 'https://example.com',
    title: 'Example',
    titleTemplate: '{title} · Example',
    description: 'Example application built with VX.',
    language: 'en',
    openGraph: {
      type: 'website',
      siteName: 'Example'
    },
    twitter: {
      card: 'summary_large_image'
    }
  }
});
```

Then add route-specific metadata:

```vx
#meta
  title: "Pricing"
  description: "Plans and pricing for Example."
#end meta

#view
  View @page {
    Title("Pricing")
  }
#end view
```

The resolved document title is `Pricing · Example`; the route description overrides the application fallback; canonical generation uses the current pathname and `siteUrl`; Open Graph and Twitter titles fall back to the resolved route title unless overridden.

## Private application shorthand

For an application that should not be indexed:

```ts
export default defineConfig({
  seo: {
    enabled: false,
    title: 'Operations',
    titleTemplate: '{title} · Operations',
    description: 'Internal operations application.'
  }
});
```

This preserves document titles and descriptions while forcing a private robots directive, emitting the same directive through `X-Robots-Tag`, disabling sitemap generation, and keeping `robots.txt` crawlable so compliant crawlers can actually read `noindex`.

The shorter `seo: false` form has the same search-visibility effect but does not provide application title or description defaults.

## Source of truth

The public types live in `packages/types/src/seo.ts`. Runtime normalization and search-document generation live in `packages/router/src/seo.ts`. Route inheritance lives in `packages/router/src/metadata-merge.ts`. Server and client materialization live in `packages/router/src/runtime/metadata.ts` and the router runtime.

The documentation verification gate checks that every public SEO field is represented in this manual and that every manual page is published by `apps/docs`.
