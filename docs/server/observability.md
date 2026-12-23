# Logging, tracing, and Server-Timing

Every ServerPlatform request gets a request-scoped logger and trace facade.

`createLogger()` emits structured records containing level, message, timestamp, optional request ID, fields, and error. The default sink writes JSON to the corresponding console method.

`createTrace()` records spans through the supplied `onSpan` callback. The platform creates a root `vx.server.request` span with HTTP method/URL attributes and final status.

The final response receives a `Server-Timing` metric such as:

```text
vx;dur=12.34
```

`createRenderFabricLogObserver()` bridges Router Render Fabric events into the same server logger without coupling the cache layer to a vendor SDK.
