# Graceful shutdown

`RunningNodeServer.close()` stops accepting work, closes idle connections where supported, waits for the Node server plus application background work, and after the configured deadline force-closes remaining connections/sockets.

During shutdown, new requests receive:

```text
503 Service Unavailable
Connection: close
Retry-After: 1
```

The default force-close deadline is 10 seconds.

For production orchestration, call `close()` on termination and ensure external load balancers stop routing new requests before the grace window expires.
