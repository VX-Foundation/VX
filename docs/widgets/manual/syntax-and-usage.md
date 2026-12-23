# Widget syntax and usage

A widget appears in `#view` by its canonical name.

```vx
#script
  state isSubmitting: Bool = false
  action submit() { }
#end script

#view
  Button("Continue") @primary {
    disabled: isSubmitting
    click => submit()
  }

  @primary {
    surface: raised
  }
#end view
```

Inside a widget body you can bind properties, bind events with `=>`, place child widgets, project named content regions where supported, and attach Visual roles after the widget/call expression.

## Properties

```vx
Input {
  name: "email"
  value: email
  disabled: saving
}
```

## Events

```vx
Input {
  change => updateEmail($event)
}
```

Event scope exposes `$event` and `$nativeEvent` to generated handlers.

## Children

Container-group widgets can own child widgets according to the compiler/view contract. A widget's explicit `content` declarations are documented separately because they have named/cardinality semantics.
