# Adapter rendering capabilities

Rendering requirements are validated against adapter capabilities during build/deployment analysis.

The capability engine checks at least:

```text
streaming
incrementalStaticRegeneration
backgroundTasks
statefulRenderCache
sharedCache
atomicLeases
strongConsistency
tagInvalidation
```

A route using streaming cannot be deployed through an adapter that declares `streaming: false`. Incremental generation similarly requires an adapter that explicitly advertises ISR support.

SWR needs background work that survives the response lifecycle. Shared cache topology requires explicit proof of a backend with strong consistency, atomic leases, and tag invalidation; `externalSharedCache: true` is intentionally insufficient.

Build emits `vx.capabilities.json` so CI/deployment tooling can explain whether each requirement is required, available, where the proof came from, and which routes caused it.
