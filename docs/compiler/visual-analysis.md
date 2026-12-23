# Visual analysis in the compiler

After view/contract checks, the compiler validates Visual role invariants and resolves the view into `VisualProgramIR`.

The result includes scoped resolved nodes, generated CSS, role names, optional style chunks/accessibility metadata, direction/writing-mode/density data, and optional keyframe blocks.

Visual resolution merges roles from the configured Design System, imported Visual modules, and local roles under the precedence rules documented in `/visual`. It preserves design-token kind information so property/token compatibility can be checked at compile time.

Dynamic Visual properties are identified separately from static properties. Static intent becomes scoped CSS; supported dynamic properties become runtime property updates. Conditions, pseudo-elements, selectors, assets, and raw CSS all pass through dedicated Visual validation before emission.
