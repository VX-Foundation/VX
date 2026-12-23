# Component contracts and mappings

Design System IR can model component semantics without loading component implementation code.

## Component contract

```ts
components: {
  PrimaryButton: {
    widget: 'Button',
    props: {
      tone: {
        type: 'enum',
        values: ['primary', 'secondary']
      }
    },
    events: {
      press: {
        payload: 'detail',
        cancelable: false
      }
    },
    slots: {
      label: { required: true }
    },
    parts: ['root', 'label'],
    states: ['hover', 'pressed'],
    accessibility: {
      role: 'button',
      accessibleName: 'required',
      focus: 'self',
      keyboard: ['enter', 'space']
    },
    tokens: {
      background: 'color.action'
    }
  }
}
```

The `widget` must correspond to a VX widget contract accepted by validation.

## External component mapping

```ts
mappings: [{
  source: 'Figma/Button',
  component: 'PrimaryButton',
  props: { variant: 'tone' },
  events: { click: 'press' },
  slots: { text: 'label' }
}]
```

Mappings are validated against the target component contract.

Mappings are metadata. They do not import external component code or grant compiler access.
