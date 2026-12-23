# Accessibility runtime helpers

The runtime exports focused helpers for cases that require browser behavior:

- `accessibleName()`;
- `createFocusTrap()`;
- `createRovingTabIndex()`;
- `announce()`;
- `contrast()`;
- `auditAccessibility()`.

`createFocusTrap()` manages activation/pause/resume/deactivation. `announce()` uses a live region with `polite` or `assertive` politeness. `contrast()` returns ratio and a level of `fail`, `aa-large`, `aa`, or `aaa`.

These helpers supplement, rather than replace, the compiler/widget accessibility contracts. Runtime audits cannot prove full WCAG conformance for an application.
