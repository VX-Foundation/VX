# Categories and semantic groups

The 44 widgets are organized into 11 documentation categories: composite, control, data, display, feedback, form, layout, media, navigation, overlay, and text.

The registry also assigns semantic groups used by compiler/runtime rules:

```text
container
text
control
media
formControl
interactive
```

Groups are not CSS classes. They let framework code reason about capability: which widgets can contain content, which are controls, which participate in form binding, which are interactive, and which accept specific Visual role kinds.

Use category to discover a widget; use groups to understand compiler/runtime behavior.
