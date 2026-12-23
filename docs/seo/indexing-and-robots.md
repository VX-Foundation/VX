# Indexing, robots, and noindex

VX separates document identity from search visibility. A page can keep a useful title and description while being explicitly non-indexable.

## Public indexing defaults

Unless disabled, effective application indexing defaults to true.

If no `robotsPolicy` and no route `robots` string is present, VX does not invent an `index, follow` meta tag. Search policy remains at crawler defaults.

## Disable indexing globally

Preferred explicit form for a private application with document defaults:

```ts
seo: {
  enabled: false,
  title: 'Operations',
  titleTemplate: '{title} · Operations'
}
```

Alternative:

```ts
seo: {
  indexing: false
}
```

Shorthand:

```ts
seo: false
```

When effective indexing is off, VX forces:

```text
noindex, nofollow, noarchive, nosnippet, noimageindex
```

A route cannot bypass this by declaring `robots: "index, follow"`.

## Disable indexing for one route

```vx
#meta
  title: "Preview"
  index: false
#end meta
```

The route remains accessible and retains its title/description, but receives the private robots directive.

## Explicit route robots string

For a globally indexable application, a route may provide a robots string:

```vx
#meta
  robots: "index, follow, max-image-preview:large"
#end meta
```

Global noindex still wins when `enabled` or effective application indexing is false, and route `index: false` also wins over a route robots string.

## Application robots fallback and precedence

`SEOConfig` may also provide an explicit application-level robots string:

```ts
seo: {
  robots: 'index, follow, max-image-preview:large'
}
```

For an otherwise indexable route, VX resolves robots instructions in this order:

1. route/layout/page `robots`;
2. application `seo.robots`;
3. the string generated from `seo.robotsPolicy`;
4. no robots tag when none is defined.

`seo.enabled:false`, effective global indexing false, and route `index:false` take precedence over all three and force the private robots directive.

## `robotsPolicy`

Application policy can be expressed structurally:

```ts
seo: {
  robotsPolicy: {
    index: true,
    follow: true,
    archive: false,
    snippet: true,
    imageIndex: true,
    maxSnippet: 160,
    maxImagePreview: 'large',
    maxVideoPreview: 30
  }
}
```

Possible emitted directives include:

```text
index
noindex
follow
nofollow
noarchive
nosnippet
noimageindex
max-snippet:<integer>
max-image-preview:none|standard|large
max-video-preview:<integer>
```

`archive: true`, `snippet: true`, and `imageIndex: true` do not emit positive directives; only their `false` forms have explicit negative directives in this implementation.

`maxSnippet` and `maxVideoPreview` must be safe integers greater than or equal to `-1`.

## HTML robots metadata

When a robots directive exists, the document renderer emits:

```html
<meta name="robots" content="...">
```

## HTTP `X-Robots-Tag`

The server mirrors resolved robots metadata into:

```http
X-Robots-Tag: ...
```

This makes the same route policy observable at the HTTP layer.

## `robots.txt`

Enabled by default through `robotsTxt: true`.

Public indexable application:

```text
User-agent: *
Allow: /
Sitemap: https://example.com/sitemap.xml
```

The sitemap line is present only when sitemap is effectively enabled.

Globally non-indexable application:

```text
User-agent: *
Allow: /
```

VX intentionally does not generate `Disallow: /` for the noindex mode. Blocking crawl can prevent a compliant crawler from loading the page and observing its HTML/HTTP noindex directive.

## Disable the robots endpoint

```ts
seo: {
  robotsTxt: false
}
```

The VX router returns no generated robots document for that feature path.

## Noindex is not privacy

SEO instructions do not enforce authentication, authorization, confidentiality, or network isolation. A public URL can still be visited directly, linked, logged, cached by intermediaries, or processed by bots that ignore crawler conventions.

Protect private content with application security controls. Use SEO noindex only as search visibility policy.
