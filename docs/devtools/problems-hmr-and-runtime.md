# Problems, HMR, build state, and runtime failures

VX DevTools consolidates structured development problems instead of reducing every failure to an unstructured console string.

## Problem sources

The Problems experience can contain:

- compiler diagnostics forwarded through the development pipeline;
- HMR diagnostics/events;
- build error/update events;
- browser runtime `error` events;
- unhandled promise rejections;
- error/warning findings from the built-in accessibility quick audit.

## Structured diagnostics

Where provided by the source subsystem, DevTools preserves fields such as:

```text
severity
code
message
file
line
column
```

This allows a problem to remain tied to framework diagnostics and `.vx` source instead of becoming only a human-readable string.

## Runtime exceptions

The overlay listens to `window.error` and emits a `diagnostic:error` observation. It also listens to `unhandledrejection` and converts the rejection reason into a diagnostic payload.

These listeners are development-only and are removed when the overlay is disposed.

## HMR

HMR uses the same protocol/store. When HMR or build events arrive, DevTools refreshes the development manifest before rendering the latest state.

This helps component/route/source inspection stay synchronized with the graph after code changes.

## Build status and the floating HUD

The HUD reads the most recent build event and current error count to display `ready`, `building`, or an error count. The footer displays a build message such as Development only, Building…, or Build failed according to the latest event.

The HUD is a development status surface, not a replacement for full terminal build output.
