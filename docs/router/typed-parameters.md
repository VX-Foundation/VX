# Typed route parameters

Dynamic segments are not only matcher syntax. VX requires the page to declare matching props.

```text
src/pages/users/[id.integer]/page.vx
```

```vx
#script
  prop id: Int
#end script
```

The compiler-facing type contract is:

| Route kind | Page prop type |
|---|---|
| `integer` | `Int` |
| `number` | `Float` |
| `boolean` | `Bool` |
| `string` | `String` |
| `uuid` | `String` |
| `slug` | `String` |
| catch-all/path | `String` |

Missing props produce `VX_ROUTE_PARAMETER_PROP_MISSING`; mismatched types produce `VX_ROUTE_PARAMETER_PROP_TYPE`; required route parameters cannot use defaulted page props.

At runtime, UUIDs are normalized to lowercase, booleans accept `true`/`1` and `false`/`0`, integers must be safe integers, and numbers must be finite.
