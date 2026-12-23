# Properties and global attributes

Each widget has registry-owned properties extracted from its primitive contract. The analyzer rejects unknown widget inputs instead of silently producing arbitrary DOM attributes.

The compiler also accepts a shared set of global widget properties:

```text
id
role
tabIndex
ariaLabel
ariaLabelledBy
ariaDescribedBy
ariaControls
ariaExpanded
ariaPressed
ariaCurrent
ariaLive
ariaAtomic
ariaHidden
dataTestId
key
ref
```

Use canonical widget properties for widget behavior and ARIA/global attributes only when native semantics do not already express the meaning.

## Client property application

The runtime handles important properties intentionally: URL-bearing attributes are sanitized; `_blank` links receive secure `rel`; values/check states update DOM properties; Image/Icon decorative state updates ARIA; IFrame trust controls sandboxing; and selected state properties can produce VX state/ARIA semantics.

## Do not use widget properties as a second styling system

A few legacy/runtime properties map to DOM inline style for compatibility. New application styling belongs in Visual roles, not ad-hoc widget-property style maps.
