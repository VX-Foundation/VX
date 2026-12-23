# Actions and mutation boundaries

Actions are named operation boundaries with an optional typed parameter list and return type.

```vx
#script
  action add(amount: Int): Int {
    count += amount
    return count
  }

  server action save(input: Payload): Payload {
    return repository.save(input)
  }
#end script
```

Parameters may be optional with `?` and may omit a type annotation, although public/transported server contracts should use explicit serializable types.

The compiler analyzes action bodies for dependencies and mutation ownership. Duplicate parameter names are diagnosed. Server actions additionally pass serialization/transport validation for parameter and return types.

Client lowering creates a managed runtime action. Server lowering registers server actions and emits transport contracts for server-owned actions when the component/runtime boundary requires it.
