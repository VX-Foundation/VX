# Accessibility quick audit

The A11y tab provides a bounded, high-signal development audit over the mounted document and maps an issue back to `.vx` source when the affected element carries a known VX source marker.

## Current checks

The built-in `auditAccessibility()` currently checks:

- `<img>` elements missing an `alt` attribute;
- buttons or `[role="button"]` controls without an accessible name;
- links with `href` but no accessible name;
- non-hidden input/textarea/select controls without a label or accessible name;
- duplicate document IDs.

Current diagnostic codes include:

```text
VX_A11Y_IMAGE_ALT_MISSING
VX_A11Y_CONTROL_NAME_MISSING
VX_A11Y_LINK_NAME_MISSING
VX_A11Y_INPUT_LABEL_MISSING
VX_A11Y_DUPLICATE_ID
```

Missing form labels are currently warnings; the other listed checks are error-level findings.

## Source mapping

When the affected element has `data-vx-source` and that source ID exists in the development manifest, the issue includes file/start/end source information for the `.vx` node.

## Deliberate scope

This audit is **not** a claim of complete WCAG conformance testing. It does not replace:

- compiler diagnostics for source-provable accessibility requirements;
- keyboard-only testing;
- screen-reader/assistive-technology testing;
- contrast analysis outside the dedicated Design System/Visual contracts;
- full semantic and ARIA review;
- automated accessibility suites used in CI/browser testing.

The DevTools audit is designed to surface common high-impact mistakes during normal development without presenting a false "accessibility passed" guarantee.
