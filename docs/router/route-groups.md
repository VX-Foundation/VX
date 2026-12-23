# Route groups

A directory wrapped in parentheses groups files without adding a URL segment.

```text
src/pages/
└─ (marketing)/
   ├─ layout.vx
   ├─ pricing/
   │  └─ page.vx       /pricing
   └─ about/
      └─ page.vx       /about
```

The scanner recognizes a route group only when the entire directory name matches `(name)`. Groups are useful for shared layouts, middleware, loaders, and policy without changing public URLs.

Because group names are absent from the URL, two different groups can still collide if they generate the same route shape. Collision detection runs after the complete graph is built.
