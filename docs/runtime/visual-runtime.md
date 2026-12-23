# Visual runtime bridge

The compiler owns the Visual language and static CSS generation. Runtime Visual helpers exist for dynamic values and semantic state.

`attachVisualIntent()` applies generated classes and `data-vx-layout` / `data-vx-role` markers. `applyVisualSemantics()` adds limited semantic ARIA/role behavior for known roles. `setVisualProperty()` converts a dynamic Visual property into CSS declarations on the element, and `setVisualState()` manages `data-vx-state` tokens.

The runtime bridge is intentionally not the full Visual compiler. For example, static role composition, media/container conditions, token validation, scoped classes, and most property validation happen before runtime. Use the complete Visual manual for the application-facing styling contract.
