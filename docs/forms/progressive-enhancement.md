# Progressive enhancement

VX starts with a native HTML form and optionally enhances that exact form in the browser.

```vx
#script
  schema Registration {
    name: String | min(2)
    email: Email
  }

  server action register(input: Registration): Any {
    invalidateTags(["users"])
    return { ok: true, status: 200, redirect: "/account" }
  }

  form registration: Registration {
    initial: { name: "", email: "" }
    action: register
    method: "post"
    enhance: true
    focusErrors: true
    authorization: "public"
    csrf: "required"
  }
#end script

#view
  Form {
    controller: registration

    ErrorSummary { controller: registration }

    Input { field: "name" ariaLabel: "Name" }
    FieldError { field: "name" }

    Input { field: "email" ariaLabel: "Email" }
    FieldError { field: "email" }

    Button("Create account") { type: "submit" }
  }
#end view
```

With JavaScript disabled, the browser submits the generated `<form>` normally. VX validates and executes the registered server form, stores safe failed state when needed, redirects with `303`, and SSR reconstructs values and errors.

With JavaScript enabled, `bindFormElement()` intercepts submission, runs configured client validation, submits the same `FormData`, applies structured server results, revalidates client data, performs Router-native navigation when available, and restores accessible focus.

`enhance: false` leaves the native browser path untouched. Enhancement is an upgrade, not a second application contract.
