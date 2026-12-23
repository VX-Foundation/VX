# Component, headless, and Visual modules

The compiler classifies parsed `.vx` modules from their actual `#view` shape.

## Component

A file with a normal `#view` is a component module.

```vx
#view
  View { Text("Hello") }
#end view
```

## Headless

A file with no `#view` is headless. Public named exports come from eligible `export` declarations in `#script`.

```vx
#script
  export const version: String = "1"
  export action normalize(value: String): String { return value.trim() }
#end script
```

## Visual

A file is classified as Visual when `#view` contains no widget children, has at least one top-level exported role, and every top-level role is exported.

```vx
#view
  export @card { surface: raised }
  export @title { typography: heading.md }
#end view
```

The shared IR also contains an `interop` module kind for framework interoperability infrastructure, but normal local `.vx` classification returns component/headless/visual.
