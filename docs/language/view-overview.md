# `#view` overview

`#view` declares the semantic render tree and top-level Visual roles. The current node grammar includes widgets/components, `if`, `when/is`, keyed collections, and text produced through widget calls/expressions rather than an HTML template language.

```vx
#script
  prop product: Object
#end script

#view
  View @page {
    Title("Catalog")
    ProductCard(product) @card
  }

  @page {
    flow: vertical
    gap: lg
  }

  @card {
    surface: raised
  }
#end view
```

Widget bodies may contain property bindings (`name: expression`), event bindings (`event => expression`), nested view nodes, content-region uses, and Visual part bindings.

Top-level local role declarations belong after/beside the tree inside `#view`; declaring a local role inside a widget body is diagnosed.
