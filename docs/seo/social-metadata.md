# Open Graph and Twitter metadata

VX renders social metadata from the same resolved route metadata used by SSR, static generation, and client navigation.

## Open Graph defaults

```ts
seo: {
  openGraph: {
    type: 'website',
    siteName: 'Example',
    locale: 'en_US',
    images: ['/social/default.png']
  }
}
```

Supported Open Graph fields are:

- `title`
- `description`
- `type`
- `url`
- `siteName`
- `locale`
- `images`

They render as `og:*` properties.

## Open Graph fallbacks

If `openGraph.title` is absent, VX uses the resolved document title.

If `openGraph.description` is absent, VX uses the resolved document description.

If `openGraph.url` is absent and a canonical URL exists, VX uses the canonical URL.

If `openGraph.images` is absent and top-level `image` exists, VX uses that image as the Open Graph image list.

## Concise Open Graph aliases

Both application defaults and route metadata provide convenient top-level aliases:

```vx
#meta
  type: "product"
  siteName: "Example Store"
  locale: "en_US"
#end meta
```

These are merged into the resolved Open Graph object. At the same scope, the concise alias wins over the corresponding nested `openGraph` property; route/layout/page scope still wins over application defaults.

## Route Open Graph override

```vx
#meta
  openGraph: {"type":"article","title":"Launch notes","images":["/social/launch.png"]}
#end meta
```

Nested scalar properties merge with inherited Open Graph defaults. An explicitly supplied child `images` array replaces inherited Open Graph images.

## Twitter metadata

```ts
seo: {
  twitter: {
    card: 'summary_large_image',
    site: '@example',
    creator: '@author',
    images: ['/social/default-twitter.png']
  }
}
```

Supported fields:

- `card`
- `site`
- `creator`
- `title`
- `description`
- `images`

Supported card values:

- `summary`
- `summary_large_image`
- `app`
- `player`

## Twitter fallbacks

If `twitter.title` is absent, VX uses the resolved document title.

If `twitter.description` is absent, VX uses the resolved document description.

Twitter images do not implicitly consume the top-level `image` convenience field. Configure `twitter.images` when a Twitter image is required.

## Concise Twitter card alias

The alias is available in both `SEOConfig` and route `#meta`. At the same scope it wins over `twitter.card`.

```vx
#meta
  twitterCard: "summary_large_image"
#end meta
```

This is merged into `twitter.card`.

## Social images in `public/`

Recommended project structure:

```text
public/
└─ social/
   ├─ default.png
   ├─ product-keyboard.png
   └─ article-launch.png
```

Then reference public URLs:

```vx
#meta
  image: "/social/product-keyboard.png"
  twitter: {"images":["/social/product-keyboard.png"]}
#end meta
```

When `siteUrl` or a request origin is available, VX converts these values to absolute HTTP(S) URLs.

## Multiple images

Both Open Graph and Twitter support arrays. VX renders one metadata tag for each image. During client navigation it removes stale framework-managed list entries when a new route has fewer images.
