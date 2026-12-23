# `#meta` document metadata

`#meta` colocates page/layout metadata with `.vx` source. Each line is `field: expression`, and duplicate or unknown fields are parser errors.

```vx
#meta
  title: product.name
  description: "Product details"
  canonical: "/products/" + product.slug
  index: true
#end meta
```

Current parser fields are:

```text
title
titleTemplate
description
language
canonical
image
index
robots
type
siteName
locale
twitterCard
alternates
openGraph
twitter
structuredData
custom
```

When TypeScript checking is enabled, each expression is assigned against the corresponding `SEOMetadata` field type in virtual TypeScript. The compiler emits metadata resolver functions for both client and server targets.

`#meta title` controls the document title pipeline; a visible `Title(...)` widget is separate view content. Disabling search indexing does not remove the page title. See `/project/seo` for the full resolver/precedence/indexing contract.
