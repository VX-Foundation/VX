# Superseded syntax and migration

The current language deliberately diagnoses several older forms instead of silently interpreting them.

## Superseded blocks

```text
#data
#state
#logic
#style
```

Use `#script` for behavior and declarations. Use top-level `@roles` inside `#view` for native Visual styling.

## Superseded statement

```text
reaction { ... }
```

Use:

```vx
#script
  effect {
    // synchronization work
  }
#end script
```

The parser emits a dedicated superseded-syntax diagnostic and suggestion. Migration tooling may automate source edits, but the language itself does not keep the old forms as an alternate runtime semantics.
