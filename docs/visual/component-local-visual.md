# Component-local Visual

The most direct Visual workflow is to keep role declarations beside the widget tree that consumes them.

```vx
#view
  View @page {
    View @hero {
      Title("VX") @heading
      Text("Compiler-native styling") @subtitle
    }
  }

  @page {
    width: fill
    minHeight: viewport
    inset: xl
  }

  @hero {
    flow: vertical
    gap: sm
    textAlign: center
  }

  @heading {
    typography: heading.xl
    tone: strong
  }

  @subtitle {
    typography: body.lg
    tone: muted
  }
#end view
```

## Local role rules

- Local names must be unique inside the `#view` block.
- Compiler-owned structural names such as `@grid`, `@row`, `@column`, and `@stack` are reserved and cannot be redefined locally.
- Local roles are semantic roles.
- Duplicate properties, duplicate compositions, and duplicate state declarations are diagnostics.
- A local role may compose semantic built-ins, design-system roles, imported Visual roles, and other compatible local roles.
- A semantic local role may not hide structural composition. Attach the structural capability directly to the widget.

## One structural + one semantic role

```vx
View @grid(columns: 3, gap: lg) @catalogCard { ... }
```

This is valid because `@grid` is structural and `@catalogCard` is semantic.

```vx
View @grid @row { ... }
```

This is rejected because two structural roles are attached to one widget.

```vx
View @card @panel { ... }
```

This is rejected because two semantic roles are attached to one widget.

The same constraint applies to role lists attached to Visual parts.
