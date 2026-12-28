# Complete SEO API reference

This chapter enumerates every public field in the SEO type surface implemented in `packages/types/src/seo.ts` plus the `SitemapEntry` programmatic sitemap type exported by `@vx-foundation/router/seo`.

## `SEOConfig`

`SEOConfig` extends `SEOMetadata`, so every route metadata field can also be supplied as an application default. It adds search-policy and site-level fields.

### `enabled?: boolean`

High-level SEO/search visibility switch. Default `true`. `false` forces effective indexing off and sitemap off but does not remove document title/description metadata.

### `indexing?: boolean`

Application indexing policy. Default `true` unless disabled by `enabled` or global `index`.

### `siteUrl?: string`

Public HTTP(S) site URL used to construct canonical, social, alternate, robots, and sitemap URLs. No credentials, query, or fragment. Trailing slash normalized away.

### `canonicalUrls?: boolean`

Automatic current-path canonical generation. Default `true`.

### `robotsPolicy?: SEORobotsPolicy`

Structured application robots directive policy.

### `robotsTxt?: boolean`

Whether VX exposes generated robots output. Default `true`.

### `sitemap?: boolean | SEOSitemapConfig`

Controls sitemap generation. Effective sitemap is always off if SEO/indexing is off. Without explicit configuration, it defaults on when `siteUrl` exists.

### `verification?: SEOVerificationConfig`

Application verification tokens converted into named metadata.

## `SEOMetadata`

### `title?: string`

Document/page title before template decoration.

### `titleTemplate?: string`

Title decoration template. `{title}` and `%s` are explicit placeholders. Without either placeholder, renderer output is `title + " " + titleTemplate`.

### `description?: string`

Document description and fallback for social descriptions.

### `language?: string`

Resolved document language; client navigation writes it to the root `lang` attribute.

### `robots?: string`

Explicit robots directive string for an otherwise indexable route. Global noindex and route `index:false` take precedence.

### `canonical?: string`

Explicit canonical URL/path. Resolved to an absolute HTTP(S) URL when a base is available.

### `image?: string`

Convenience social image. Resolved to an absolute URL when possible and used as the Open Graph image fallback when `openGraph.images` is absent.

### `alternates?: readonly SEOAlternateLanguage[]`

Alternate language URL list. A child-provided list replaces inherited alternates.

### `openGraph?: SEOOpenGraphMetadata`

Nested Open Graph metadata.

### `twitter?: SEOTwitterMetadata`

Nested Twitter metadata.

### `structuredData?: object | readonly object[]`

JSON-LD object or array of objects. Child value replaces inherited structured data.

### `custom?: Readonly<Record<string, string>>`

Additional named meta entries. Parent/global and child/route maps merge by key.

### `index?: boolean`

At route scope, `false` forces private robots policy for that route. At application scope, this is an alias considered before `indexing`; if both global values are supplied they must agree.

### `type?: string`

Concise alias merged into `openGraph.type`.

### `siteName?: string`

Concise alias merged into `openGraph.siteName`.

### `locale?: string`

Concise alias merged into `openGraph.locale`.

### `twitterCard?: 'summary' | 'summary_large_image' | 'app' | 'player'`

Concise alias merged into `twitter.card`.

## `SEOOpenGraphMetadata`

### `title?: string`

Explicit `og:title`. Falls back to the resolved document title.

### `description?: string`

Explicit `og:description`. Falls back to document description.

### `type?: string`

`og:type`.

### `url?: string`

Explicit `og:url`. Falls back to canonical when available.

### `siteName?: string`

`og:site_name`.

### `locale?: string`

`og:locale`.

### `images?: readonly string[]`

One or more `og:image` values. Route child array replaces inherited Open Graph images.

## `SEOTwitterMetadata`

### `card?: 'summary' | 'summary_large_image' | 'app' | 'player'`

Twitter card kind.

### `site?: string`

Twitter site identity.

### `creator?: string`

Twitter creator identity.

### `title?: string`

Twitter-specific title, falling back to resolved document title.

### `description?: string`

Twitter-specific description, falling back to document description.

### `images?: readonly string[]`

One or more Twitter image meta values. Route child array replaces inherited Twitter images.

## `SEOAlternateLanguage`

### `language: string`

Value written to `hreflang`.

### `href: string`

Alternate URL/path; resolved against the SEO URL base when available.

## `SEORobotsPolicy`

### `index?: boolean`

Emits `index` or `noindex`.

### `follow?: boolean`

Emits `follow` or `nofollow`.

### `archive?: boolean`

`false` emits `noarchive`; `true` emits nothing.

### `snippet?: boolean`

`false` emits `nosnippet`; `true` emits nothing.

### `imageIndex?: boolean`

`false` emits `noimageindex`; `true` emits nothing.

### `maxSnippet?: number`

Emits `max-snippet:<integer>`. Must be a safe integer >= -1.

### `maxImagePreview?: 'none' | 'standard' | 'large'`

Emits `max-image-preview:<value>`.

### `maxVideoPreview?: number`

Emits `max-video-preview:<integer>`. Must be a safe integer >= -1.

## `SEOSitemapConfig`

### `enabled?: boolean`

Explicit sitemap enable/disable flag, still subordinate to global SEO/indexing state.

### `exclude?: readonly string[]`

Absolute pathname patterns. Exact match or trailing-`*` prefix matching.

### `changeFrequency?: 'always' | 'hourly' | 'daily' | 'weekly' | 'monthly' | 'yearly' | 'never'`

Global sitemap change-frequency default.

### `priority?: number`

Global sitemap priority default from 0 through 1.

## `SEOVerificationConfig`

### `google?: string`

Rendered as `google-site-verification`.

### `bing?: string`

Rendered as `msvalidate.01`.

### `yandex?: string`

Rendered as `yandex-verification`.

### `other?: Readonly<Record<string, string>>`

Additional verification/custom named meta entries.

## `SitemapEntry`

Programmatic sitemap input exported by the SEO package.

### `pathname: string`

Absolute pathname beginning with `/`. Non-absolute pathnames are skipped by the renderer.

### `lastModified?: string | Date`

Serialized as ISO `lastmod`; invalid dates throw.

### `changeFrequency?: SEOSitemapConfig['changeFrequency']`

Entry-specific override of the global sitemap default.

### `priority?: number`

Entry-specific priority value rendered to one decimal place. The configuration normalizer validates global priority; callers providing programmatic entries should keep entry priority in the sitemap-defined 0..1 range.

## Public functions in `@vx-foundation/router/seo`

### `normalizeSEOConfig(input)`

Validates and freezes effective SEO configuration defaults.

### `resolveSEOMetadata(config, route, url?)`

Merges application and route metadata, resolves canonical and URL-bearing social values, enforces indexing policy, applies concise Open Graph/Twitter aliases, and returns frozen metadata. Document-title/description fallbacks for `og:title`, `og:description`, `twitter:title`, and `twitter:description` are applied by the router metadata renderer when tags are materialized.

### `robotsDirective(policy)`

Converts `SEORobotsPolicy` into a comma-separated robots directive string.

### `searchEngineHeaders(metadata)`

Returns an immutable header map containing `x-robots-tag` when robots metadata exists.

### `renderRobotsTxt(config, requestUrl)`

Creates generated robots content or returns no generated document when disabled.

### `renderSitemapXml(entries, config, requestUrl)`

Creates deterministic sitemap XML or returns no generated document when sitemap/search indexing is disabled.

### `PRIVATE_ROBOTS_DIRECTIVE`

Framework constant: `noindex, nofollow, noarchive, nosnippet, noimageindex`.
