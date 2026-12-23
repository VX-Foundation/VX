# Props, models, outputs, content, parts, and refs

`componentProp()` normalizes a literal or borrowed StateNode into a prop signal. Required props without a supplied value or fallback throw at runtime as defense in depth.

`componentModel()` supports controlled and uncontrolled models. Writes always emit the declared model output; local state changes only for uncontrolled models.

`createOutputDispatcher()` accepts only declared output names. Emitting an undeclared output throws.

`mountContentRegion()` projects content without inserting a wrapper element. A provider must return a DOM Node, a valid mount block, or `null`.

`applyVisualPart()` lets a parent attach only the Visual overrides exposed by a child part and owns effects created for dynamic Visual values.

`assignComponentRef()` supports callback refs and `{ current }` refs and clears the ref on cleanup.
