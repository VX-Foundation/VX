# Declarations, visibility, and execution side

Every data declaration records an execution side of `client` or `server`. The default side is `client` unless the declaration has the `server` modifier or is intrinsically server-owned, such as `cache fragment`.

```vx
#script
  const localLabel: String = "Local"

  server action save(input: Payload): Payload {
    // server body
  }

  export derive publicValue: String = localLabel
#end script
```

## `server`

`server` is not a comment or bundler hint. The semantic partition pass uses the recorded side to reject client access to server-only declarations and server capture of client-owned state.

## `export`

The compiler extracts public headless exports from `export const`, `export derive`, `export query`, `export action`, `export store`, `export schema`, and `export form`. Component props/outputs/content/parts/models are already public component-contract concepts and have their own contract rules.

## Duplicate modifiers

Repeating `server` or `export` on one declaration is a syntax diagnostic. The parser does not silently collapse duplicate modifiers.
