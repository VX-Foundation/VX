# `when` / `is` pattern matching

`when` matches one value against a deliberately small pattern grammar.

```vx
#script
  prop result: Object
#end script

#view
  when result {
    is Success(value) { Text(value.label) }
    is "empty" { Text("Empty") }
    is 404 { Text("Not found") }
    else { Text("Unknown") }
  }
#end view
```

Supported pattern categories are:

- `_` wildcard;
- string, number, boolean, `null`, or `None` literals;
- named patterns such as `Success`;
- named binding patterns such as `Success(value)`.

Named patterns use ASCII identifier/dotted-name syntax. A `when` requires at least one `is` branch. Duplicate patterns, duplicate fallback branches, patterns after an unconditional wildcard, and branches after `else` are diagnosed as duplicate/unreachable where statically provable.
