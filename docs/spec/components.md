# Components

A VX component contract can include generics, props, models, outputs, content regions, Visual parts, context, forwarding capabilities, and public headless exports depending on module kind.

Props are parent-owned. Script `model` declarations create a prop-like model plus the declared output channel. Outputs are closed named channels. Content regions use `required`, `optional`, or `multiple` cardinality. Visual parts use `any`, `container`, `text`, `control`, or `media` kinds.

Component use sites are validated against the resolved component graph: required props/content, output names, call arguments, generics, part bindings, forwarding targets, and other contract rules are checked before lowering.

Component project resolution is bounded and boundary-safe; imported custom components require project compilation rather than unresolved isolated lowering.
