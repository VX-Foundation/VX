# Document, hydration state, and bootstrap

`renderDocument()` owns the outer HTML document produced by VX server rendering.

## Document shape

The current structure is conceptually:

```html
<!doctype html>
<html lang="...">
  <head>...</head>
  <body>
    <main id="vx-app" data-vx-ssr="route-id">
      <!-- route HTML -->
    </main>
    <!-- optional __VX_STATE__ -->
    <!-- optional client entry -->
  </body>
</html>
```

## Serialized state

When hydration is not `none`, the server serializes:

```text
routeId
url
hydration
queries
islands
resumable
forms
```

through the versioned safe server serializer. The payload is JSON data, not executable JavaScript.

## Client entry

The module client entry is omitted when hydration is `none` or when no client entry is configured. Integrity metadata produces `integrity` plus `crossorigin="anonymous"`.

## Stream bootstrap

For streamed documents, the server generates a per-request nonce and injects the small stream patch bootstrap into `<head>`. The server's default CSP includes that nonce so the inline bootstrap can execute without enabling general inline scripts.
