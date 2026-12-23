# Rendering security, CSP, and serialization

Rendering treats server output, hydration state, URLs, and streaming payloads as security boundaries.

## HTML and attributes

Server helpers escape text and attributes. URL attributes pass through runtime URL sanitization/secure external-link handling rather than being concatenated blindly.

## Safe state serialization

`serializeServerValue()` emits a versioned JSON envelope and escapes `<`, `>`, `&`, U+2028, and U+2029 so data cannot terminate a script payload. It rejects functions, symbols, circular references, unsupported prototypes, non-finite numbers, and prototype-pollution keys.

Default limits are:

```text
maxDepth        100
maxNodes        100000
maxSourceBytes  8 MiB
maxStringBytes  4 MiB
```

`deserializeServerValue()` accepts only that versioned safe envelope and reconstructs the supported tagged values under the same safety limits.

Supported structured built-ins include `Date`, `URL`, `Map`, `Set`, `bigint`/`BigInt`, and `undefined` through explicit tagged forms. Object keys `__proto__`, `constructor`, and `prototype` are explicitly forbidden during serialization/deserialization to prevent prototype-pollution payloads.

## CSP

The server default CSP uses `script-src 'self'`. Streamed documents create a cryptographic request nonce and extend script policy with that nonce for the inline stream bootstrap. Script attributes remain disabled.

## Response headers

Server responses add defensive defaults including `nosniff`, strict referrer policy, frame denial, restrictive permissions policy, COOP, CORP, origin agent cluster, and cross-domain policy denial unless an application response has already provided an explicit value.
