# Accessibility analysis

`validateAccessibility()` performs source-provable checks over the view tree before code generation.

Current diagnostic families include accessible-name checks for buttons, links, controls, dialogs, images/icons/iframes; duplicate IDs; nested interactive controls; positive tabindex; keyboard model concerns; autofocus; announcement quality; and unresolved accessibility references.

The compiler can only prove what is statically present in the source/known contracts. Runtime behavior such as actual focus restoration, route announcements, dialog focus traps, or computed contrast belongs to runtime/widget/testing layers.

Accessibility diagnostics are part of normal compiler output. They are not a separate optional linter that can be assumed to run after build.
