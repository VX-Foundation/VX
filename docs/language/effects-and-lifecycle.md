# Effects and lifecycle directives

`effect` synchronizes reactive state with an external side effect. It may be anonymous or named.

```vx
#script
  effect analytics {
    analytics.track("opened", productId)
  }
#end script
```

Client lowering uses the managed-effect runtime and compiler semantic checks enforce effect-related constraints. Server-owned effects have stricter scope rules and browser effects do not run as a persistent reactive effect during SSR.

## Lifecycle directives

The current lifecycle directives are block directives terminated with matching `@end` markers:

```vx
#script
  @mount
    console.log("mounted")
  @end mount

  @update
    console.log("updated")
  @end update

  @unmount
    console.log("unmounted")
  @end unmount
#end script
```

Lifecycle directives are client-owned in the current parser. An unknown directive is diagnosed.

`reaction` is old syntax and is diagnosed as superseded by `effect`.
