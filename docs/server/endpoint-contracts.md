# Typed endpoint contracts

`defineEndpoint()` creates a stable endpoint contract around request decoding and response serialization.

```ts
const createUser = defineEndpoint({
  id: 'users.create',
  methods: ['POST'],
  contentTypes: ['application/json'],
  body: {
    maxBytes: 64 * 1024,
    codec: { parse: decodeUser }
  },
  output: { parse: decodeUserResult, serialize: encodeUserResult }
}, async ({ context, input, params }) => {
  context.responseHeaders.set('x-endpoint', 'users.create');
  return saveUser(input, params);
});
```

Contract IDs must match `[A-Za-z0-9._:-]{1,256}`. Methods are normalized to uppercase and deduplicated.

Wrong method returns `405` with `Allow`; rejected content type returns `415`; parsing/codec `RangeError`, `TypeError`, and `SyntaxError` failures become `400 VX_ENDPOINT_INPUT`. Unexpected application errors are re-thrown to the surrounding server error boundary.
