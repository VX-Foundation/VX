# Background work and waitUntil

`context.waitUntil(promise)` tracks work that may outlive the immediate handler response.

The ServerPlatform maintains a bounded set of pending work; `maxWaitUntil` defaults to 128. Rejected background work is logged instead of becoming an unhandled rejection.

`waitForBackgroundWork()` resolves when currently tracked tasks settle. Node graceful shutdown and `VXServerApplication.waitForBackgroundWork()` use this contract.

Router Render Fabric SWR/background revalidation can be wired into the same lifecycle through `scheduleBackgroundTask` when `createServerApplication()` wraps the Router with ServerPlatform.

Do not use background work as an unbounded job queue. Durable/offline jobs require an external queue or platform service.
