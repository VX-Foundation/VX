# Forms, controls, and validation

Form widgets are integrated with `@vx-foundation/forms` rather than being generic DOM wrappers only.

`Form`, `FormError`, and `ErrorSummary` participate in form-controller integration. The canonical form-control group contains Checkbox, DatePicker, FileUpload, Input, Radio, Select, Slider, Switch, and TextArea; `FieldError` participates in field-error association.

## Client behavior

Form binding can stabilize form/field IDs, synchronize controller state with value/checked state, attach accessibility attributes, bind field errors, focus ErrorSummary links, and apply CSRF metadata where configured.

## SSR behavior

Server helpers emit form action/method identity, method override when needed, multipart encoding where required, field name/id/value/checked state, invalid/described-by attributes, CSRF fields and deterministic error links.

Server validation remains authoritative. Keep field names stable so server/client reconciliation and error-summary targets remain deterministic.
