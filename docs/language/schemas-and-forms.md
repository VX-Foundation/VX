# Schemas and forms

VX includes a compiler-owned schema/form declaration layer for forms that need typed server validation and progressive enhancement.

```vx
#script
  schema Registration {
    email: Email
    name: String | min(2) | max(80)
    age?: Int | min(0)
  }

  server action submitRegistration(input: Registration): Any {
    return register(input)
  }

  form registration: Registration {
    initial: { email: "", name: "" }
    action: submitRegistration
    method: "post"
    enhance: true
    resetOnSuccess: false
    validateOn: ["blur", "submit"]
    focusErrors: true
    authorization: "public"
    csrf: "required"
  }
#end script
```

## Built-in schema field types

The current validator recognizes `String`, `Email`, `Int`, `Float`, `Number`, `Bool`, `Boolean`, `Date`, `File`, `List<T>`, and other schemas declared in the same component.

## Rules

String/email fields support `min`, `max`, `pattern`, `email`, `url`, `trim`, and `sensitive` according to their arity. Number fields support `min`/`max`; lists support `min`/`max`; files support `maxSize`, `mime`, and `extension`.

## Form options

Current option names are `action`, `initial`, `method`, `enhance`, `resetOnSuccess`, `validateOn`, `steps`, `focusErrors`, `authorization`, and `csrf`. `initial` is required by current validation. Supported methods are post/put/patch; authorization is public/authenticated; CSRF is required/same-origin/disabled.
