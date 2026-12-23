# Adapter capability engine

Before application target compilation, VX analyzes the Router graph against the selected adapter's declared capabilities and writes:

```text
vx.capabilities.json
```

The capability model includes:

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

The report contains resolved adapter capabilities, calculated requirements, machine-readable decisions, and diagnostics.

Examples of requirements come from streamed routes, incremental generation, background revalidation, and Render Fabric cache topology. A shared cache cannot be proven by a boolean alone; the external shared-cache capability contract records strong consistency, atomic leases, and tag invalidation explicitly.

A capability error fails the build before Vite target compilation, preventing an application from producing a deployment artifact whose platform cannot preserve its routing/rendering semantics.
