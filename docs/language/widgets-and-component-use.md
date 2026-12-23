# Widgets and imported component use

A view node begins with a widget/component identifier. Native widgets are compiler-known primitives; imported component default bindings use the same view position.

```vx
#script
  import ProductCard from "./ProductCard.vx"
  prop product: Object
  action onSelected(event) { }
#end script

#view
  ProductCard(product) {
    selected => onSelected($event)
    tone: "featured"
  }
#end view
```

## Call form

`Widget(expression)` records a call argument. `Widget()` is legal and records no blank argument. Imported component validation uses the call argument only when there is exactly one required target prop that can receive it; ambiguous call contracts are diagnosed.

## Body bindings

```vx
Button("Save") {
  disabled: saving
  click => save()
}
```

A colon is a property binding. `=>` is an event/output binding. Native-widget names and their public contracts are documented in `/widgets`; imported component contracts are checked against the resolved component module graph.
