# Query policies

Runtime defaults are:

```text
staleTimeMs        0
retentionTimeMs    300000 (5 minutes)
retries            2
retryDelayMs       250
retryBackoff       exponential
execution          universal
networkMode        online
deduplicate        true
refreshOnFocus     false
refreshOnReconnect true
refetchIntervalMs  0
structuralSharing  true
persist            false
```

The `.vx` language names are `stale`, `retain`, `retry`, `retryDelay`, `backoff`, `execute`, `network`, `deduplicate`, `refreshOnFocus`, `refreshOnReconnect`, `refreshInterval`, `structuralSharing`, `persist`, `tags`, and `enabled`.

Duration syntax accepts zero or `ms`, `s`, `m`, and `h` literals.

`networkMode` supports `online`, `always`, and `offline-first`. `execution` supports `universal`, `server`, and `client`; compiler semantic analysis prevents obviously incompatible server/client declaration combinations.

`persist: true` does not itself write IndexedDB/localStorage. It marks the record for persistence-aware dehydration; durable persistence is provided by `@vx-foundation/data` or application infrastructure.
