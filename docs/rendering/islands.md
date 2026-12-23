# Islands hydration

`hydration: "islands"` keeps static server DOM outside interactive component boundaries untouched and hydrates only compiler-marked interactive components.

## How the compiler marks islands

A component is considered interactive when its compiled module uses component imports or interactive script/view features such as state, forms, models, context, effects, actions, queries, stores, lifecycle directives, or event bindings.

For an interactive component, the generated server wrapper returns an island range only when the active server context uses island hydration:

```text
interactive component
      ↓
render component HTML
      ↓
renderIsland(...)
      ↓
<!--vx:island:...:start-->
HTML
<!--vx:island:...:end-->
```

The island descriptor (id, module id, strategy, props) is stored in `__VX_STATE__`.

## Browser activation

The generated browser entry detects `state.hydration === "islands"`, creates an import-glob module table, calls `hydrateIslands()`, and tells the router to adopt the existing server document until the first navigation.

Only top-level island ranges are activated by `hydrateIslands()`. Nested interactive components are owned by the top-level island component tree rather than independently rehydrated twice.

## Current strategy surface

The runtime supports:

```text
load
lazy
idle
visible
interaction
```

However, compiler-generated server component wrappers currently call `renderIsland()` without a strategy argument, so the declarative compiled path uses the default **`load`** strategy. The other strategies are available to low-level runtime integrations, not as a current route/component syntax guarantee.
