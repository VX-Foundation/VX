# Getting started with VX SEO

This chapter takes a new VX application from no explicit SEO configuration to a production-ready baseline.

## 1. Configure the production site identity

Add `seo` to `vx.config.ts`:

```ts
import { defineConfig } from '@vx-foundation/core';

export default defineConfig({
  site: 'https://example.com',
  seo: {
    title: 'Example',
    titleTemplate: '{title} · Example',
    description: 'Products, documentation, and support from Example.',
    language: 'en'
  }
});
```

Top-level `site` is a core production-origin field. In the current VX implementation, core configuration maps it into the effective SEO `siteUrl` when `seo.siteUrl` is not explicitly set. SEO therefore uses it for canonical/search/social URL resolution; this chapter does not imply that unrelated subsystems consume `site` unless their own documentation says so. You can set `seo.siteUrl` explicitly when SEO needs a different public base.

The effective SEO site URL must be HTTP(S). It may include a deployment base path, but it cannot contain credentials, a query string, or a fragment. VX normalizes a trailing slash away.

## 2. Add metadata to each important route

Use `#meta` in the page module:

```vx
#meta
  title: "Documentation"
  description: "Learn how to build applications with VX."
#end meta
```

Do not write a second manual `<title>` tag. The router owns route metadata and keeps server output and client navigation consistent.

## 3. Add shared metadata in layouts

A layout can establish defaults for all descendants:

```vx
#meta
  titleTemplate: "{title} · Store"
  description: "Browse the Store catalog."
#end meta
```

A child page can replace only what changes:

```vx
#meta
  title: "Mechanical Keyboard"
  description: "Low-profile mechanical keyboard."
#end meta
```

## 4. Add social sharing defaults

```ts
export default defineConfig({
  site: 'https://example.com',
  seo: {
    title: 'Example',
    titleTemplate: '{title} · Example',
    description: 'Example products.',
    image: '/social/default.png',
    openGraph: {
      type: 'website',
      siteName: 'Example'
    },
    twitter: {
      card: 'summary_large_image',
      site: '@example'
    }
  }
});
```

`image` is a convenience image for Open Graph when `openGraph.images` is not present. Configure `twitter.images` separately when you need a Twitter-specific image.

## 5. Put social image files in `public/`

Example:

```text
public/
└─ social/
   ├─ default.png
   └─ pricing.png
```

Use public URLs in metadata:

```vx
#meta
  image: "/social/pricing.png"
#end meta
```

With `siteUrl`, VX resolves this to an absolute HTTP(S) URL before rendering social metadata.

## 6. Decide whether the site is public or private

Public site:

```ts
seo: {
  siteUrl: 'https://example.com'
}
```

Private/internal application:

```ts
seo: {
  enabled: false,
  title: 'Admin',
  titleTemplate: '{title} · Admin'
}
```

Or the shorthand:

```ts
seo: false
```

Do not use `seo: false` as an access-control mechanism. Use authentication and authorization for actual privacy.

## 7. Verify a page before release

Check the server-rendered or statically generated HTML, not only the live DOM after JavaScript runs. Confirm that the response contains the expected:

- `<title>`
- `meta[name="description"]`
- `link[rel="canonical"]` for public canonicalized routes
- `meta[name="robots"]`
- Open Graph tags
- Twitter tags
- alternate links when configured
- JSON-LD when configured

For private routes, also check the `X-Robots-Tag` response header.

## 8. Verify generated search documents

For public sites with sitemap enabled:

```text
/robots.txt
/sitemap.xml
```

For globally non-indexable applications, sitemap output is disabled. `/robots.txt` remains crawlable when enabled so `noindex` can be observed on actual pages.

## 9. Continue through the manual

The next chapter explains every application-level setting, its default, and how URL normalization works.
