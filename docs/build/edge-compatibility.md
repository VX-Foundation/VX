# Edge compatibility verification

Edge output is scanned after Vite compilation.

The current check reports/fails on:

```text
node:* imports
Buffer
process.env
__dirname
require(...)
```

If one or more violations are found, VX throws an `AggregateError` named as an edge compatibility verification failure.

## Purpose and limit

This gate catches common Node-runtime leakage in the **emitted edge bundle**. It is stronger than checking source imports alone because it sees transformed output.

It is not an exhaustive validator for every Web API/provider limitation. A package can avoid Node globals and still depend on APIs missing from a particular platform. The adapter capability engine separately validates high-level VX requirements such as streaming, ISR, background tasks, and cache topology.
