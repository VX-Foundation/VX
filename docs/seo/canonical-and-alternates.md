# Canonical URLs and alternate languages

Canonical and alternate links identify the public URL relationships between equivalent or localized documents.

## Automatic canonical URLs

Automatic canonical generation is enabled by default through `canonicalUrls: true`.

With:

```ts
seo: {
  siteUrl: 'https://example.com'
}
```

and a request/navigation URL:

```text
https://internal-host.test/products?sort=price#specs
```

for route pathname `/products`, VX resolves the canonical pathname against `siteUrl` and does not preserve query or fragment state:

```html
<link rel="canonical" href="https://example.com/products">
```

## Explicit canonical URL

A route can provide one:

```vx
#meta
  canonical: "/products/keyboard"
#end meta
```

When a URL base is available, VX converts it to an absolute HTTP(S) URL.

An explicit route canonical takes precedence over automatic canonical generation.

## Application canonical fallback

Because `SEOConfig` extends `SEOMetadata`, an application may also provide an explicit canonical fallback:

```ts
seo: {
  canonical: '/canonical-root'
}
```

The exact precedence is:

1. route/layout/page `canonical`;
2. application `seo.canonical`;
3. automatic current-path canonical when `canonicalUrls` is enabled and the current URL is known.

A global canonical is therefore intentionally reused by routes that do not override it. Use it only when that is actually the canonical relationship you want; for normal multi-page sites, automatic current-path canonical generation is usually the better default.

## Disable automatic canonical generation

```ts
seo: {
  canonicalUrls: false
}
```

This disables the current-path canonical fallback. Use explicit `canonical` metadata where needed.

## `siteUrl` and base paths

For:

```ts
siteUrl: 'https://example.com/app'
```

root-relative SEO paths are joined below `/app`:

```text
/docs → https://example.com/app/docs
```

Configure `siteUrl` to match the public deployment, not an internal origin used between infrastructure components.

## Alternate languages

Application-wide alternates:

```ts
seo: {
  siteUrl: 'https://example.com',
  alternates: [
    { language: 'en', href: '/en/docs' },
    { language: 'pt-BR', href: '/pt-br/docs' }
  ]
}
```

Rendered form:

```html
<link rel="alternate" hreflang="en" href="https://example.com/en/docs">
<link rel="alternate" hreflang="pt-BR" href="https://example.com/pt-br/docs">
```

## Route-specific alternates

```vx
#meta
  alternates: [{"language":"en","href":"/en/pricing"},{"language":"pt-BR","href":"/pt-br/precos"}]
#end meta
```

A child alternate list replaces the inherited list when explicitly supplied.

## URL validation

When a base is available, alternate and canonical URLs must resolve to HTTP(S). Unsafe schemes are rejected instead of being emitted into the document.
