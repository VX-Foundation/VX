# Structured data, verification, and custom metadata

VX supports JSON-LD structured data, search-engine verification tokens, and framework-managed custom named metadata through the same route metadata pipeline.

## Structured data object

```vx
#meta
  structuredData: {"@context":"https://schema.org","@type":"WebPage","name":"Products"}
#end meta
```

VX renders:

```html
<script type="application/ld+json">...</script>
```

## Multiple JSON-LD objects

```vx
#meta
  structuredData: [{"@context":"https://schema.org","@type":"WebSite","name":"Example"},{"@context":"https://schema.org","@type":"BreadcrumbList","itemListElement":[]}]
#end meta
```

The renderer writes one JSON-LD script per array entry.

## Dynamic structured data

```vx
#meta
  structuredData: product.schema
#end meta
```

The value must resolve to an object or array of objects accepted by the metadata contract.

A child route's `structuredData` replaces inherited structured data when explicitly supplied.

## Script-safety behavior

The server renderer serializes structured data with JSON and escapes `<`, `>`, and `&` in the serialized text. This prevents structured-data values from terminating the JSON-LD script element and injecting a new HTML script block.

## Search-engine verification

Configure application verification tokens:

```ts
seo: {
  verification: {
    google: 'google-token',
    bing: 'bing-token',
    yandex: 'yandex-token'
  }
}
```

VX maps them to named meta entries:

```text
google → google-site-verification
bing   → msvalidate.01
yandex → yandex-verification
```

Verification tokens must be non-empty strings.

## Other verification systems

```ts
seo: {
  verification: {
    other: {
      'service-verification': 'token'
    }
  }
}
```

The key becomes the meta `name`; the value becomes `content`.

## Custom metadata

Application level:

```ts
seo: {
  custom: {
    'application-name': 'Example'
  }
}
```

Route level:

```vx
#meta
  custom: {"application-name":"Example Docs","feature-id":"docs"}
#end meta
```

`custom` values are named metadata:

```html
<meta name="application-name" content="Example Docs">
```

Application verification metadata and global custom metadata are merged first, then route custom metadata is merged by key.

## Client-navigation cleanup

VX marks metadata it owns. When navigating, custom meta nodes no longer present in the resolved metadata are removed instead of accumulating across pages.
