# Experimental switches

`experimental` is currently typed as:

```ts
Record<string, boolean>
```

and defaults to an empty object.

```ts
experimental: {
  someFeature: true
}
```

## Current contract

The generic type allows named boolean flags, but a flag only has behavior when an actual VX subsystem reads that exact key. The existence of `experimental` is not evidence that arbitrary feature names are recognized.

Documentation for an experimental feature should therefore identify the specific key and implementation that consumes it. Do not rely on undocumented flags or assume unknown keys are rejected by `loadConfig()`; the current generic record does not provide a central allowlist.

Because experimental behavior can change faster than stable configuration, keep these flags isolated and remove them when the consuming feature graduates or is removed.
