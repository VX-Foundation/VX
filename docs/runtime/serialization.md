# Server serialization

`serializeServerValue()` and `deserializeServerValue()` transport structured runtime state safely across the server/browser boundary.

Supported values include null, booleans, strings, finite numbers, `undefined`, `bigint`, `Date`, `URL`, arrays, `Map`, `Set`, and plain objects. Functions, symbols, circular references, non-finite numbers, unsupported prototypes, and dangerous object keys are rejected.

Current default server serialization limits are:

```text
maxDepth        100
maxNodes        100000
maxSourceBytes  8 MiB
maxStringBytes  4 MiB
```

`escapeScriptJson()` escapes characters that would be unsafe when embedding serialized state in HTML script contexts.

Query dehydration uses a separate but compatible versioned serializer with its own 100-depth/100,000-node protections.
