# Widget security

Widget security is enforced across compiler/runtime boundaries rather than left to individual applications.

Important protections include:

- known-property/event validation;
- URL-scheme sanitization;
- sanitized `srcset` candidates;
- restricted data/blob URL use;
- secure `_blank` rel values;
- default IFrame sandbox/referrer policy;
- escaped/validated SSR attributes and content;
- Visual value validation instead of arbitrary CSS injection for normal styling;
- controlled form/server output.

A widget is not a security boundary for untrusted HTML. Do not feed arbitrary HTML/code into application content without the framework's explicit trusted-content mechanisms and applicable sanitization policy.
