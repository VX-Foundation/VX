# Outputs, content regions, and Visual parts

Reusable components expose closed interaction and composition boundaries through `output`, `content`, and `part` declarations.

```vx
#script
  output selected: Product
  content header: optional
  content default: required
  content actions: multiple
  part root: container
  part label: text
#end script
```

Content cardinalities are exactly:

```text
required
optional
multiple
```

Visual part kinds are exactly:

```text
any
container
text
control
media
```

The compiler validates required content, declared outlets, duplicate contract members, output binding names/payloads, and Visual part type compatibility. Parts are explicit customization boundaries rather than arbitrary access to internal nodes.
