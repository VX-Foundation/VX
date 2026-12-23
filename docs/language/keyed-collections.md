# Keyed collections

Collection iteration requires an explicit structural key.

```vx
#script
  prop products: Array
#end script

#view
  for product, index in products keyed(product.id) {
    ProductCard(product)
  } loading {
    Spinner()
  } empty {
    Text("No products")
  } error problem {
    Text(problem.message)
  } transition("fade")
#end view
```

The grammar is:

```text
for item[, index] in collection keyed(keyExpression) { ... }
```

The item/index names must be distinct. Current optional fallback branch names are `loading`, `empty`, and `error`; only `error` can bind an error name before its body. Duplicate fallback branches are diagnostics.

The explicit key is part of the language contract because client lowering uses it to preserve item identity rather than relying on array position alone.
