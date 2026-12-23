# Titles, descriptions, and language

Titles, descriptions, and document language are document identity. They are intentionally independent from the decision to allow search indexing.

## Application title

```ts
seo: {
  title: 'Example'
}
```

This is the fallback when a route has no title of its own.

## Route title

```vx
#meta
  title: "Pricing"
#end meta
```

The renderer emits:

```html
<title>Pricing</title>
```

unless a title template is active.

## `titleTemplate`

Recommended form:

```ts
seo: {
  title: 'Example',
  titleTemplate: '{title} · Example'
}
```

A route title `Pricing` becomes:

```html
<title>Pricing · Example</title>
```

VX also accepts `%s` as the title placeholder:

```ts
titleTemplate: '%s · Example'
```

If a template contains neither `{title}` nor `%s`, the renderer appends it after the title separated by a space. Prefer an explicit placeholder so the output is obvious.

## Clean fallback behavior

A global application title should not become `Example · Example` on an otherwise untitled route. The SEO resolver removes the global `titleTemplate` when neither the route nor inherited route metadata contributes a route title/template requiring decoration.

Result:

```html
<title>Example</title>
```

## Layout-specific title templates

Layouts may replace the inherited template:

```vx
#meta
  titleTemplate: "{title} · Store"
#end meta
```

This is useful when a major section needs its own title hierarchy.

## Description

Application fallback:

```ts
seo: {
  description: 'Example products and services.'
}
```

Page override:

```vx
#meta
  description: "Compare Example plans and features."
#end meta
```

The renderer emits:

```html
<meta name="description" content="Compare Example plans and features.">
```

Open Graph and Twitter descriptions fall back to the resolved document description unless explicitly overridden in their nested objects.

## Language

```ts
seo: {
  language: 'en'
}
```

or per route/layout:

```vx
#meta
  language: "pt-BR"
#end meta
```

On the server, the resolved language is part of document metadata. During client navigation, VX updates `document.documentElement.lang`.

## Disabling indexing does not remove title

This is valid:

```ts
seo: {
  enabled: false,
  title: 'Operations',
  titleTemplate: '{title} · Operations'
}
```

with:

```vx
#meta
  title: "Users"
#end meta
```

The page still renders:

```html
<title>Users · Operations</title>
```

while search visibility is forced to noindex through robots metadata and response headers.
