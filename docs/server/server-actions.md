# Server actions and RPC

`defineEndpoint()` is a separate endpoint primitive; compiler-generated server actions are dispatched by the Router server through `@vx-foundation/runtime/server`.

The client action transport uses the VX RPC path and media type and sends a CSRF header when a page token is available. The server validates the action contract, argument count/types, origin/CSRF policy, authorization hook, and serialized return value.

`ServerApplicationOptions` exposes:

```ts
authorizeAction
verifyActionCsrf
maxActionBodyBytes
```

The runtime server-action default maximum body is 64 KiB and the implementation rejects configured maxima above 1 MiB. The payload must contain an `args` array and is checked for unsafe keys/depth/node limits.

Action responses use `application/vnd.vx.action+json` and `cache-control: no-store`.
