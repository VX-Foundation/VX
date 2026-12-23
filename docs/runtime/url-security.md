# Runtime URL security

DOM/server code shares URL safety helpers through `sanitizeURLAttribute`, `isURLAttribute`, and `secureExternalRelation`.

URL sanitization is context-aware and rejects dangerous schemes/values rather than blindly assigning untrusted strings to URL-bearing attributes. External relations are normalized to include the security relationship required for external navigation where applicable.

The component forwarding runtime also rejects dangerous forwarded attributes such as `innerHTML`, `outerHTML`, `srcdoc`, `on*` attribute names, unsafe object keys, and legacy dangerous style properties such as `behavior` and `-moz-binding`.

This is defense in depth. It does not make arbitrary user HTML safe; raw HTML remains outside the normal widget/Visual contract.
