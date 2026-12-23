# SEO configuration model

Application-wide SEO policy is configured through `seo` in `vx.config.ts`. The value is either `false` or an `SEOConfig` object.

## `seo: false`

```ts
export default defineConfig({
  seo: false
});
```

This is normalized as an SEO configuration with `enabled: false` and `indexing: false`. It forces non-indexable route metadata and disables sitemap generation. It does not erase page-local `title`, `description`, or other document metadata.

## Default resolved policy

With no special options, the resolver defaults to:

```text
enabled        true
indexing       true
canonicalUrls  true
robotsTxt      true
sitemap        enabled when siteUrl exists, otherwise disabled unless explicitly enabled
```

`enabled: false` always forces effective indexing off and sitemap off.

## `enabled`

`enabled` is the high-level search visibility switch.

```ts
seo: {
  enabled: false,
  title: 'Internal Portal'
}
```

When false, VX forces private robots directives regardless of a route's requested `robots` string.

## `indexing` and global `index`

At application scope, `index` is a concise alias for `indexing` because `SEOConfig` extends `SEOMetadata`.

```ts
seo: {
  indexing: false
}
```

and:

```ts
seo: {
  index: false
}
```

have the same effective indexing behavior. If both are provided and disagree, configuration validation fails.

Prefer `indexing` at application scope and `index` inside route metadata so intent remains obvious.

## Shared `site` origin and `seo.siteUrl`

VX also exposes the top-level `site` field. The current core configuration loader maps it into SEO as `seo.siteUrl` when that SEO-specific field is absent:

```ts
export default defineConfig({
  site: 'https://example.com',
  seo: {
    title: 'Example',
    titleTemplate: '{title} · Example'
  }
});
```

During configuration resolution, top-level `site` becomes the effective SEO `siteUrl` when `seo.siteUrl` is not explicitly set.

If both exist, the explicit SEO value wins:

```ts
export default defineConfig({
  site: 'https://example.com',
  seo: {
    siteUrl: 'https://search.example.com'
  }
});
```

Use top-level `site` when you want the core application origin to supply the SEO base automatically. Use `seo.siteUrl` when SEO intentionally needs a different public base. No behavior for assets, PWA, or adapters is implied here unless those subsystems explicitly consume `site` in their own contracts.

## `siteUrl`

```ts
seo: {
  siteUrl: 'https://example.com'
}
```

VX accepts only HTTP(S) URLs without credentials, query strings, or fragments.

Valid examples:

```text
https://example.com
https://example.com/product
http://localhost:4173
```

Invalid examples include:

```text
javascript:alert(1)
https://user:password@example.com
https://example.com?preview=1
https://example.com#section
```

A trailing slash is normalized away.

### Base-path deployments

If the application is publicly rooted below a path:

```ts
siteUrl: 'https://example.com/vx'
```

VX joins root-relative SEO paths with that base path. A route `/docs` canonicalizes to `https://example.com/vx/docs`.

## `canonicalUrls`

Default: `true`.

When true and the router knows the current URL, VX creates a canonical URL from the current pathname. Query strings and fragments are not included.

```ts
seo: {
  canonicalUrls: false
}
```

turns off automatic canonical generation. An explicit route `canonical` can still be resolved when supplied.

## Global document metadata

`SEOConfig` inherits normal metadata fields:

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
- `index`
- `type`
- `siteName`
- `locale`
- `twitterCard`

Application defaults are merged with route/layout metadata by the SEO resolver. This includes the inherited `SEOMetadata` fields themselves; they are not documentation-only aliases. In particular:

- global `robots` is the fallback robots string for otherwise indexable routes, after which route `robots` can override it; global/route noindex policy still wins over both;
- global `canonical` is an explicit canonical fallback and is used before automatic current-path canonical generation; route `canonical` wins over the global value;
- global `type`, `siteName`, and `locale` are expanded into Open Graph defaults;
- global `twitterCard` is expanded into the Twitter card default.

At the same scope, concise aliases (`type`, `siteName`, `locale`, `twitterCard`) take precedence over the corresponding nested `openGraph`/`twitter` property. A more specific route/layout scope then takes precedence over the less specific application scope.

## URL resolution

When VX resolves URL-bearing metadata, the preferred base is:

1. `seo.siteUrl`, when configured;
2. otherwise the current request/navigation origin, when available;
3. otherwise the original relative value remains relative when no base is available.

URL-bearing fields include:

- `image`
- `canonical`
- `alternates[].href`
- `openGraph.url`
- `openGraph.images[]`
- `twitter.images[]`

When a base exists, resolved URLs must use HTTP(S). Unsafe schemes are rejected.

## Validation behavior

The SEO normalizer validates configuration at startup/build configuration load. Important failures include:

- non-boolean values for boolean policy fields;
- disagreeing `index` and `indexing`;
- empty strings for required string values when the field is present;
- malformed `siteUrl`;
- non-object sitemap configuration;
- non-absolute sitemap exclusion patterns;
- invalid sitemap priority;
- empty verification tokens;
- invalid HTTP(S) SEO URLs during metadata resolution.

Treat these errors as configuration defects; do not catch and ignore them in application code.
