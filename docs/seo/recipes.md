# SEO recipes

These recipes combine the individual API features into complete application patterns.

## Public marketing site

```ts
export default defineConfig({
  seo: {
    siteUrl: 'https://example.com',
    title: 'Example',
    titleTemplate: '{title} · Example',
    description: 'Example products and services.',
    language: 'en',
    image: '/social/default.png',
    openGraph: { type: 'website', siteName: 'Example', locale: 'en_US' },
    twitter: { card: 'summary_large_image', site: '@example', images: ['/social/default.png'] },
    sitemap: { enabled: true, exclude: ['/preview*'] }
  }
});
```

## Product page

```vx
#meta
  title: product.name
  description: product.summary
  type: "product"
  image: product.socialImage
  twitter: {"card":"summary_large_image","images":[product.socialImage]}
  structuredData: product.schema
#end meta
```

## Article page

```vx
#meta
  title: article.title
  description: article.excerpt
  openGraph: {"type":"article","images":[article.socialImage]}
  twitterCard: "summary_large_image"
  structuredData: article.schema
#end meta
```

## Localized documentation

```ts
seo: {
  siteUrl: 'https://example.com',
  title: 'Docs',
  titleTemplate: '{title} · Docs'
}
```

```vx
#meta
  title: "Routing"
  language: "pt-BR"
  canonical: "/pt-br/docs/routing"
  alternates: [{"language":"en","href":"/en/docs/routing"},{"language":"pt-BR","href":"/pt-br/docs/routing"}]
#end meta
```

## Internal dashboard

```ts
export default defineConfig({
  seo: {
    enabled: false,
    title: 'Operations',
    titleTemplate: '{title} · Operations',
    description: 'Internal operations console.'
  }
});
```

```vx
#meta
  title: "Overview"
#end meta
```

Result: a useful browser title plus enforced noindex policy and no sitemap.

## Public site with one private preview route

Global config remains indexable:

```ts
seo: {
  siteUrl: 'https://example.com',
  title: 'Example',
  titleTemplate: '{title} · Example'
}
```

Preview route:

```vx
#meta
  title: "Campaign preview"
  index: false
#end meta
```

## Search verification

```ts
seo: {
  verification: {
    google: process.env.GOOGLE_SITE_VERIFICATION,
    bing: process.env.BING_SITE_VERIFICATION,
    other: {
      'custom-search-verification': process.env.CUSTOM_SEARCH_TOKEN
    }
  }
}
```

Ensure your configuration loading model supplies non-empty strings when these fields are present; empty verification tokens are rejected.

## Custom robots limits

```ts
seo: {
  robotsPolicy: {
    index: true,
    follow: true,
    archive: false,
    maxSnippet: 180,
    maxImagePreview: 'large',
    maxVideoPreview: 30
  }
}
```

## Disable automatic canonical URLs

```ts
seo: {
  siteUrl: 'https://example.com',
  canonicalUrls: false
}
```

Then provide explicit canonical metadata only on routes that require it.
