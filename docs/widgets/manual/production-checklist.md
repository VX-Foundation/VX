# Widget production checklist

Before shipping:

- use only canonical widgets or explicitly imported VX components;
- run widget registry generation/checks after framework contract changes;
- verify client and SSR lowering for affected primitives;
- inspect accessible names, keyboard operation, focus order and error states;
- test no-JavaScript/`hydration: none` pages where applicable;
- keep server/client widget properties deterministic;
- verify URL-bearing media/link properties against the security policy;
- keep IFrames sandboxed unless a deliberate trusted boundary requires otherwise;
- test forms with server validation, CSRF, invalid fields and ErrorSummary;
- test collection identity/virtualization for large data sets;
- verify semantic events you depend on are actually dispatched by the current runtime/component layer;
- use Visual for styling and verify generated CSS delivery;
- keep the docs gate and generated registry in sync with the release.
