# `.vx` language recipes

These recipes combine the current language constructs without relying on undocumented syntax.

## Typed interactive component

```vx
#script
  prop label: String
  model value: Int = 0 emits change

  action increment() {
    value++
    emit change(value)
  }
#end script

#view
  Button(label + ": " + value) {
    click => increment()
  }
#end view
```

## Headless utility module

```vx
#script
  export const productPageSize: Int = 24
  export derive pageLabel: String = "Products"
#end script
```

## Visual module

```vx
#view
  export @productCard {
    surface: raised
    corner: lg
    inset: lg
  }
#end view
```

## Page metadata

```vx
#meta
  title: "Catalog"
  description: "Browse products."
#end meta
```
